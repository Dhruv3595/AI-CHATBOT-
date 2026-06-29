import os
from dataclasses import dataclass
from typing import Dict, List, Optional

from .knowledge import local_support_response

try:
    import httpx
except ImportError:  # pragma: no cover - dependency is listed in requirements.
    httpx = None

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass  # python-dotenv is optional but recommended


SYSTEM_PROMPT = """
You are an AI-assisted IT support chatbot for a customer service desk.
Answer with practical troubleshooting steps, ask for missing diagnostic details when needed,
and recommend ticket escalation for outages, security concerns, administrator-only changes,
hardware replacement, or unresolved business-critical issues.
Keep responses professional, concise, and structured.
Never ask the user to reveal passwords, tokens, or private credentials.
"""


PROVIDERS: Dict[str, Dict[str, object]] = {
    "local": {
        "label": "Local Assist",
        "requires_key": False,
        "models": ["it-support-rules"],
    },
    "openai": {
        "label": "OpenAI",
        "requires_key": True,
        "models": ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1"],
    },
    "gemini": {
        "label": "Google Gemini",
        "requires_key": True,
        "models": ["gemini-1.5-flash", "gemini-1.5-pro"],
    },
    "groq": {
        "label": "Groq",
        "requires_key": True,
        "models": ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"],
    },
}


@dataclass
class ProviderResult:
    text: str
    provider: str
    model: str
    confidence: float
    provider_error: bool = False


def _trim_history(messages: List[Dict[str, str]], limit: int = 10) -> List[Dict[str, str]]:
    clean = []
    for message in messages[-limit:]:
        role = message.get("role", "user")
        content = str(message.get("content", "")).strip()
        if role in {"user", "assistant"} and content:
            clean.append({"role": role, "content": content[:5000]})
    return clean


async def _chat_completions(
    endpoint: str,
    api_key: str,
    model: str,
    history: List[Dict[str, str]],
    timeout: float = 30.0,
) -> str:
    if httpx is None:
        raise RuntimeError("httpx is not installed")

    payload = {
        "model": model,
        "messages": [{"role": "system", "content": SYSTEM_PROMPT}] + history,
        "temperature": 0.2,
        "max_tokens": 900,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(endpoint, headers=headers, json=payload)
        response.raise_for_status()
        data = response.json()
    return data["choices"][0]["message"]["content"].strip()


async def _gemini(api_key: str, model: str, history: List[Dict[str, str]]) -> str:
    if httpx is None:
        raise RuntimeError("httpx is not installed")

    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    contents = []
    for message in history:
        role = "model" if message["role"] == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": message["content"]}]})

    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 900},
    }
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.post(endpoint, params={"key": api_key}, json=payload)
        response.raise_for_status()
        data = response.json()

    candidates = data.get("candidates", [])
    if not candidates:
        raise RuntimeError("Gemini returned no candidates")
    parts = candidates[0].get("content", {}).get("parts", [])
    return "\n".join(part.get("text", "") for part in parts).strip()


def _local_result(message: str, provider: str = "local", model: str = "it-support-rules", error_note: Optional[str] = None) -> ProviderResult:
    local = local_support_response(message)
    text = str(local["text"])
    if error_note:
        text = f"{error_note}\n\n{text}"
    return ProviderResult(
        text=text,
        provider=provider,
        model=model,
        confidence=float(local["confidence"]),
        provider_error=bool(error_note),
    )


async def generate_reply(
    provider: str,
    model: Optional[str],
    api_key: Optional[str],
    message: str,
    history: List[Dict[str, str]],
) -> ProviderResult:
    provider = (provider or "local").lower()
    provider_config = PROVIDERS.get(provider, PROVIDERS["local"])
    selected_model = model or str(provider_config["models"][0])
    clean_history = _trim_history(history)

    if provider == "local" or not provider_config.get("requires_key"):
        return _local_result(message, "local", "it-support-rules")

    # Get API key from environment variables if not provided
    if not api_key:
        env_key_map = {
            "openai": "OPENAI_API_KEY",
            "gemini": "GEMINI_API_KEY",
            "groq": "GROQ_API_KEY",
        }
        env_var = env_key_map.get(provider)
        if env_var:
            api_key = os.getenv(env_var)
    
    if not api_key:
        note = f"{provider_config['label']} API key not found in environment variables, using local IT support engine."
        return _local_result(message, provider, selected_model, note)

    try:
        if provider == "openai":
            text = await _chat_completions(
                "https://api.openai.com/v1/chat/completions",
                api_key,
                selected_model,
                clean_history,
            )
        elif provider == "groq":
            text = await _chat_completions(
                "https://api.groq.com/openai/v1/chat/completions",
                api_key,
                selected_model,
                clean_history,
            )
        elif provider == "gemini":
            text = await _gemini(api_key, selected_model, clean_history)
        else:
            return _local_result(message, "local", "it-support-rules")
    except Exception as exc:
        note = f"The selected AI provider was unavailable ({exc.__class__.__name__}), so I used the local IT support engine."
        return _local_result(message, provider, selected_model, note)

    local = local_support_response(message)
    return ProviderResult(
        text=text,
        provider=provider,
        model=selected_model,
        confidence=max(float(local["confidence"]), 0.78),
        provider_error=False,
    )

