from typing import Dict, List, Tuple


SUPPORT_GUIDES: List[Dict[str, object]] = [
    {
        "category": "Account and Password",
        "keywords": ["password", "login", "signin", "sign in", "account", "mfa", "otp", "locked", "reset"],
        "steps": [
            "Confirm the username and make sure Caps Lock is off.",
            "Try a password reset from the approved self-service portal.",
            "If MFA is enabled, verify the authenticator time sync and backup method.",
            "Wait 10 minutes after repeated failed attempts before retrying.",
            "Escalate if the account remains locked or access is business-critical.",
        ],
    },
    {
        "category": "Network and Connectivity",
        "keywords": ["wifi", "wi-fi", "internet", "network", "connectivity", "lan", "router", "slow", "latency"],
        "steps": [
            "Check whether the issue affects one device or multiple users.",
            "Restart the device network adapter and reconnect to the correct network.",
            "Test a known internal site and a public site to separate local and internet issues.",
            "Capture the error message, location, and time of impact.",
            "Escalate immediately if multiple users or production systems are affected.",
        ],
    },
    {
        "category": "VPN and Remote Access",
        "keywords": ["vpn", "remote", "work from home", "remote access", "tunnel", "gateway"],
        "steps": [
            "Confirm the user is connected to the internet before opening the VPN client.",
            "Check the VPN profile, username format, and MFA prompt.",
            "Disconnect and reconnect after clearing stale sessions.",
            "Try an alternate network to rule out ISP or firewall restrictions.",
            "Escalate if the user cannot access business-critical systems after reconnecting.",
        ],
    },
    {
        "category": "Email and Collaboration",
        "keywords": ["email", "mail", "outlook", "teams", "calendar", "attachment", "inbox", "spam"],
        "steps": [
            "Check webmail to confirm whether the issue is app-specific.",
            "Restart the email or collaboration client and verify account sync status.",
            "Review mailbox quota, attachment size, and blocked sender rules.",
            "For Teams or meetings, test audio/video devices and sign in again.",
            "Escalate suspected phishing, missing mail, or organization-wide outages.",
        ],
    },
    {
        "category": "Software and Application",
        "keywords": ["software", "application", "app", "install", "license", "update", "crash", "error", "bug"],
        "steps": [
            "Record the application name, version, device, and exact error text.",
            "Restart the application and check whether updates are pending.",
            "Confirm the user has the correct license and role permissions.",
            "Try the same workflow in a browser or alternate device if available.",
            "Escalate repeat crashes, license failures, or blocked business workflows.",
        ],
    },
    {
        "category": "Hardware and Device",
        "keywords": ["laptop", "desktop", "monitor", "keyboard", "mouse", "printer", "scanner", "device", "hardware"],
        "steps": [
            "Confirm power, cables, docking station, and indicator lights.",
            "Restart the device and test with another cable or port if possible.",
            "For printers, check queue status, paper, toner, and network reachability.",
            "Collect the asset tag, operating system, and recent changes.",
            "Escalate physical damage, repeated failures, or device replacement needs.",
        ],
    },
    {
        "category": "Security Incident",
        "keywords": ["virus", "malware", "phishing", "hacked", "breach", "suspicious", "ransomware", "compromised"],
        "steps": [
            "Disconnect the affected device from the network if compromise is suspected.",
            "Do not delete evidence such as emails, screenshots, or warning messages.",
            "Change passwords from a trusted device only after the security team advises it.",
            "Report sender, links, attachments, device name, and time of event.",
            "Escalate immediately to the security or incident response queue.",
        ],
    },
    {
        "category": "Server and Cloud Service",
        "keywords": ["server", "database", "cloud", "aws", "azure", "gcp", "service down", "production", "deployment"],
        "steps": [
            "Check service health dashboards, monitoring alerts, and recent deployments.",
            "Identify affected users, region, service, and start time.",
            "Review logs for authentication, capacity, configuration, or dependency failures.",
            "Apply the approved rollback or failover runbook only if authorized.",
            "Escalate production impact immediately with severity and business context.",
        ],
    },
]


HIGH_PRIORITY_TERMS = {
    "critical",
    "urgent",
    "production",
    "prod",
    "outage",
    "down",
    "breach",
    "hacked",
    "ransomware",
    "data loss",
    "all users",
    "multiple users",
}

ESCALATION_TERMS = {
    "ticket",
    "human",
    "agent",
    "admin",
    "escalate",
    "not resolved",
    "still not working",
    "cannot fix",
    "manager",
    "sla",
}


def _score_guide(message: str, guide: Dict[str, object]) -> int:
    text = message.lower()
    return sum(1 for keyword in guide["keywords"] if str(keyword).lower() in text)


def best_guide(message: str) -> Tuple[Dict[str, object], int]:
    scored = [(guide, _score_guide(message, guide)) for guide in SUPPORT_GUIDES]
    scored.sort(key=lambda item: item[1], reverse=True)
    return scored[0]


def classify_issue(message: str) -> Dict[str, str]:
    guide, score = best_guide(message)
    text = message.lower()

    if any(term in text for term in HIGH_PRIORITY_TERMS):
        priority = "Critical" if any(term in text for term in ["breach", "hacked", "ransomware", "production", "outage"]) else "High"
    elif any(term in text for term in ["unable", "cannot", "can't", "error", "failed", "locked"]):
        priority = "Medium"
    else:
        priority = "Low"

    category = str(guide["category"]) if score > 0 else "General IT Support"
    return {"category": category, "priority": priority}


def confidence_for(message: str) -> float:
    _, score = best_guide(message)
    if score >= 3:
        return 0.91
    if score == 2:
        return 0.82
    if score == 1:
        return 0.71
    return 0.56


def make_subject(message: str, category: str) -> str:
    clean = " ".join(message.replace("\n", " ").split())
    if not clean:
        return f"{category} request"
    if len(clean) > 74:
        clean = clean[:71].rstrip() + "..."
    return clean[0].upper() + clean[1:]


def local_support_response(message: str) -> Dict[str, object]:
    guide, score = best_guide(message)
    issue = classify_issue(message)
    confidence = confidence_for(message)

    if score == 0:
        steps = [
            "Share the affected application, device, or service name.",
            "Include the exact error message and when the problem started.",
            "Mention whether the issue affects only one user or multiple users.",
            "Try a restart or sign-out/sign-in if the issue is limited to one device.",
            "Create a ticket if the issue blocks work or needs administrator access.",
        ]
        intro = "I can triage this as a general IT support request."
    else:
        steps = list(guide["steps"])
        intro = f"This looks like a {issue['category']} issue."

    numbered_steps = "\n".join(f"{index}. {step}" for index, step in enumerate(steps, start=1))
    response = (
        f"{intro}\n\n"
        f"Recommended action plan:\n{numbered_steps}\n\n"
        "If the issue is business-critical, affects multiple users, or remains unresolved after these checks, "
        "I will create a support ticket for admin follow-up."
    )

    return {
        "text": response,
        "category": issue["category"],
        "priority": issue["priority"],
        "confidence": confidence,
    }


def should_escalate(message: str, confidence: float, priority: str, provider_error: bool = False) -> bool:
    text = message.lower()
    if any(term in text for term in ESCALATION_TERMS):
        return True
    if priority in {"Critical", "High"}:
        return True
    if provider_error and confidence < 0.75:
        return True
    return confidence < 0.60

