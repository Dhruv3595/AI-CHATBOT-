from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .database import SupportStore
from .knowledge import classify_issue, make_subject, should_escalate
from .providers import PROVIDERS, generate_reply
from .auth_routes import router as auth_router
from .admin_routes import router as admin_router
from .auth import get_current_user, get_optional_user, TokenData


app = FastAPI(
    title="AI-Assisted Chatbot for Automated IT Support",
    description="React and FastAPI service desk chatbot with multi-provider AI, ticket escalation, and admin panel.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        "http://localhost:5176",
        "http://127.0.0.1:5176",
        "http://localhost:5177",
        "http://127.0.0.1:5177",
        "http://localhost:5178",
        "http://127.0.0.1:5178",
        "http://localhost:5179",
        "http://127.0.0.1:5179",
        "http://localhost:5180",
        "http://127.0.0.1:5180",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(auth_router)
app.include_router(admin_router)

store = SupportStore()


def make_id(prefix: str) -> str:
    return f"{prefix}-{uuid4().hex[:10].upper()}"


def make_title(message: str) -> str:
    clean = " ".join(message.split())
    if not clean:
        return "New IT support chat"
    return clean[:58] + ("..." if len(clean) > 58 else "")


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    provider: str = "local"
    model: Optional[str] = None
    api_key: Optional[str] = None
    conversation_id: Optional[str] = None
    user_email: Optional[str] = None
    auto_create_ticket: bool = True


class TicketCreate(BaseModel):
    subject: str = Field(..., min_length=1, max_length=160)
    description: str = Field(..., min_length=1, max_length=5000)
    category: str = "General IT Support"
    priority: str = "Medium"
    conversation_id: Optional[str] = None
    user_email: Optional[str] = None


class TicketUpdate(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    category: Optional[str] = None
    assignee: Optional[str] = None
    resolution: Optional[str] = None
    user_email: Optional[str] = None
    subject: Optional[str] = None
    description: Optional[str] = None


@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "service": "ai-it-support-chatbot"}


@app.get("/api/providers")
def providers() -> Dict[str, Any]:
    return {"providers": PROVIDERS}


@app.post("/api/chat")
async def chat(request: ChatRequest, current_user: Optional[TokenData] = Depends(get_optional_user)) -> Dict[str, Any]:
    conversation_id = request.conversation_id or make_id("CONV")
    user_id = current_user.user_id if current_user else None
    
    store.create_or_touch_conversation(conversation_id, make_title(request.message), user_id=user_id)

    user_message = store.add_message(
        make_id("MSG"),
        conversation_id,
        "user",
        request.message,
        request.provider,
        request.model,
    )

    history = [
        {"role": message["role"], "content": message["content"]}
        for message in store.get_messages(conversation_id)
    ]

    provider_result = await generate_reply(
        request.provider,
        request.model,
        request.api_key,
        request.message,
        history,
    )

    assistant_message = store.add_message(
        make_id("MSG"),
        conversation_id,
        "assistant",
        provider_result.text,
        provider_result.provider,
        provider_result.model,
    )

    issue = classify_issue(request.message)
    ticket = None
    if request.auto_create_ticket and should_escalate(
        request.message,
        provider_result.confidence,
        issue["priority"],
        provider_result.provider_error,
    ):
        ticket = store.create_ticket(
            make_id("TKT"),
            make_subject(request.message, issue["category"]),
            request.message,
            issue["category"],
            issue["priority"],
            conversation_id=conversation_id,
            user_id=user_id,
            user_email=request.user_email,
        )

    if user_id:
        store.log_audit(user_id, "CHAT_MESSAGE", "conversation", conversation_id)

    return {
        "conversation_id": conversation_id,
        "user_message": user_message,
        "assistant_message": assistant_message,
        "provider": provider_result.provider,
        "model": provider_result.model,
        "confidence": provider_result.confidence,
        "ticket": ticket,
    }


@app.get("/api/conversations")
def conversations(current_user: Optional[TokenData] = Depends(get_optional_user)) -> Dict[str, Any]:
    if current_user:
        return {"conversations": [c for c in store.list_conversations() if c.get("user_id") == current_user.user_id]}
    return {"conversations": store.list_conversations()}


@app.get("/api/conversations/{conversation_id}")
def conversation(conversation_id: str, current_user: Optional[TokenData] = Depends(get_optional_user)) -> Dict[str, Any]:
    result = store.get_conversation(conversation_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if current_user and result.get("user_id") and result.get("user_id") != current_user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized to view this conversation")
    return result


@app.delete("/api/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, current_user: Optional[TokenData] = Depends(get_optional_user)) -> Dict[str, str]:
    result = store.get_conversation(conversation_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if current_user and result.get("user_id") and result.get("user_id") != current_user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this conversation")
    deleted = store.delete_conversation(conversation_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return {"status": "deleted"}


@app.get("/api/tickets")
def tickets(status: str = Query("All"), current_user: TokenData = Depends(get_current_user)) -> Dict[str, Any]:
    """Users see their own tickets only; admins see all."""
    if current_user.role == "USER":
        return {"tickets": store.list_tickets(status=status, user_id=current_user.user_id)}
    return {"tickets": store.list_tickets(status=status)}


@app.get("/api/tickets/{ticket_id}")
def get_ticket_detail(ticket_id: str, current_user: TokenData = Depends(get_current_user)) -> Dict[str, Any]:
    """Get ticket details including admin responses (user-facing)."""
    ticket = store.get_ticket(ticket_id)
    if ticket is None:
        raise HTTPException(status_code=404, detail="Ticket not found")
    # Regular users can only see their own tickets
    if current_user.role == "USER" and ticket.get("user_id") != current_user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    responses = store.get_ticket_responses(ticket_id)
    return {"ticket": ticket, "responses": responses}


@app.post("/api/tickets")
def create_ticket(ticket: TicketCreate, current_user: TokenData = Depends(get_current_user)) -> Dict[str, Any]:
    result = store.create_ticket(
        make_id("TKT"),
        ticket.subject,
        ticket.description,
        ticket.category,
        ticket.priority,
        conversation_id=ticket.conversation_id,
        user_id=current_user.user_id,
        user_email=ticket.user_email or current_user.email,
    )
    store.log_audit(current_user.user_id, "CREATE_TICKET", "ticket", result["id"])
    return {"ticket": result}


@app.patch("/api/tickets/{ticket_id}")
def update_ticket(ticket_id: str, updates: TicketUpdate, current_user: Optional[TokenData] = Depends(get_optional_user)) -> Dict[str, Any]:
    payload = updates.dict(exclude_unset=True)
    result = store.update_ticket(ticket_id, payload)
    if result is None:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if current_user:
        store.log_audit(current_user.user_id, "UPDATE_TICKET", "ticket", ticket_id)
    return {"ticket": result}


@app.get("/api/stats")
def stats(current_user: Optional[TokenData] = Depends(get_optional_user)) -> Dict[str, Any]:
    """Returns stats scoped to current user. Admins get global stats."""
    if current_user and current_user.role == "USER":
        # User-scoped stats — only count their own tickets
        user_tickets = store.list_tickets(user_id=current_user.user_id)
        by_status: Dict[str, int] = {}
        by_priority: Dict[str, int] = {}
        for t in user_tickets:
            by_status[t["status"]] = by_status.get(t["status"], 0) + 1
            by_priority[t["priority"]] = by_priority.get(t["priority"], 0) + 1
        user_convs = [c for c in store.list_conversations() if c.get("user_id") == current_user.user_id]
        total_msgs = sum(c.get("message_count", 0) for c in user_convs)
        return {
            "tickets_by_status": by_status,
            "tickets_by_priority": by_priority,
            "total_conversations": len(user_convs),
            "total_messages": total_msgs,
        }
    # Admin or unauthenticated — return global stats
    return store.stats()

