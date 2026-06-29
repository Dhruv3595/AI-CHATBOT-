"""
Admin panel API routes for ticket management
"""
from typing import Optional
from fastapi import APIRouter, HTTPException, status, Depends
from pydantic import BaseModel, Field
from .auth import get_admin_user, TokenData
from .database import SupportStore

router = APIRouter(prefix="/api/admin", tags=["admin"])
store = SupportStore()


# ========== MODELS ==========

class TicketResponseRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=5000)


class TicketUpdateRequest(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    category: Optional[str] = None
    assignee: Optional[str] = None
    assigned_to_user_id: Optional[str] = None
    resolution: Optional[str] = None


class AdminStatsResponse(BaseModel):
    total_users: int
    total_admins: int
    total_conversations: int
    total_tickets: int
    tickets_by_status: dict
    tickets_by_priority: dict
    active_sessions: int


# ========== TICKET MANAGEMENT ==========

@router.get("/tickets")
async def list_admin_tickets(
    status: Optional[str] = None,
    assigned_to: Optional[str] = None,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    List all tickets with optional filters (admin only)
    """
    tickets = store.list_tickets(
        status=status,
        assigned_to_user_id=assigned_to if assigned_to == current_user.user_id else None
    )
    
    store.log_audit(
        current_user.user_id,
        "LIST_TICKETS",
        "ticket",
        details=f"status={status}, assigned_to={assigned_to}"
    )
    
    return {
        "tickets": tickets,
        "total": len(tickets)
    }


@router.get("/tickets/{ticket_id}")
async def get_admin_ticket(
    ticket_id: str,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Get ticket details with responses (admin only)
    """
    ticket = store.get_ticket(ticket_id)
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found"
        )
    
    responses = store.get_ticket_responses(ticket_id)
    
    store.log_audit(current_user.user_id, "VIEW_TICKET", "ticket", ticket_id)
    
    return {
        "ticket": ticket,
        "responses": responses
    }


@router.patch("/tickets/{ticket_id}")
async def update_admin_ticket(
    ticket_id: str,
    request: TicketUpdateRequest,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Update ticket status, priority, assignment (admin only)
    """
    ticket = store.get_ticket(ticket_id)
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found"
        )
    
    # If assigning to someone, verify the user exists
    if request.assigned_to_user_id:
        assigned_user = store.get_user_by_id(request.assigned_to_user_id)
        if not assigned_user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Assigned user not found"
            )
    
    # Prepare update payload
    updates = {}
    if request.status:
        updates["status"] = request.status
    if request.priority:
        updates["priority"] = request.priority
    if request.category:
        updates["category"] = request.category
    if request.assignee:
        updates["assignee"] = request.assignee
    if request.assigned_to_user_id:
        updates["assigned_to_user_id"] = request.assigned_to_user_id
    if request.resolution:
        updates["resolution"] = request.resolution
    
    updated_ticket = store.update_ticket(ticket_id, updates)
    
    store.log_audit(
        current_user.user_id,
        "UPDATE_TICKET",
        "ticket",
        ticket_id,
        details=str(updates)
    )
    
    return {"ticket": updated_ticket}


@router.post("/tickets/{ticket_id}/responses")
async def add_ticket_response(
    ticket_id: str,
    request: TicketResponseRequest,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Add a response to a ticket (admin only)
    """
    # Verify ticket exists
    ticket = store.get_ticket(ticket_id)
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found"
        )
    
    response = store.add_ticket_response(
        ticket_id=ticket_id,
        admin_id=current_user.user_id,
        message=request.message
    )
    
    store.log_audit(
        current_user.user_id,
        "ADD_TICKET_RESPONSE",
        "ticket",
        ticket_id
    )
    
    return {
        "response": response,
        "ticket_id": ticket_id
    }


@router.get("/tickets/{ticket_id}/responses")
async def get_admin_ticket_responses(
    ticket_id: str,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Get all responses for a ticket (admin only)
    """
    ticket = store.get_ticket(ticket_id)
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found"
        )
    
    responses = store.get_ticket_responses(ticket_id)
    
    return {
        "ticket_id": ticket_id,
        "responses": responses,
        "total": len(responses)
    }


# ========== ADMIN DASHBOARD STATS ==========

@router.get("/stats", response_model=dict)
async def get_admin_stats(current_user: TokenData = Depends(get_admin_user)):
    """
    Get admin dashboard statistics (admin only)
    """
    users = store.list_users()
    admins = store.list_users(role="ADMIN")
    
    # Get base stats
    base_stats = store.stats()
    
    # Get total tickets
    all_tickets = store.list_tickets()
    
    return {
        "total_users": len(users),
        "total_admins": len(admins),
        "total_conversations": base_stats.get("total_conversations", 0),
        "total_tickets": len(all_tickets),
        "tickets_by_status": base_stats.get("tickets_by_status", {}),
        "tickets_by_priority": base_stats.get("tickets_by_priority", {}),
        "recent_tickets": all_tickets[:10],
        "timestamp": str(__import__('datetime').datetime.utcnow().isoformat())
    }


# ========== USER MANAGEMENT (ADMIN) ==========

@router.get("/users-activity")
async def get_users_activity(
    limit: int = 50,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Get user activity logs (admin only)
    """
    logs = store.get_audit_logs(limit=limit)
    
    return {
        "logs": logs,
        "total": len(logs)
    }


@router.get("/users/{user_id}/activity")
async def get_user_activity(
    user_id: str,
    limit: int = 50,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Get specific user activity logs (admin only)
    """
    user = store.get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    logs = store.get_audit_logs(user_id=user_id, limit=limit)
    
    store.log_audit(
        current_user.user_id,
        "VIEW_USER_ACTIVITY",
        "user",
        user_id
    )
    
    return {
        "user_id": user_id,
        "logs": logs,
        "total": len(logs)
    }


@router.get("/users/{user_id}/tickets")
async def get_user_tickets(
    user_id: str,
    status: Optional[str] = None,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Get all tickets for a specific user (admin only)
    """
    user = store.get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    tickets = store.list_tickets(status=status, user_id=user_id)
    
    return {
        "user_id": user_id,
        "tickets": tickets,
        "total": len(tickets)
    }


# ========== TICKET QUEUE & ESCALATION ==========

@router.get("/queue")
async def get_ticket_queue(
    priority: Optional[str] = None,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Get ticket queue (open and in-progress tickets) (admin only)
    """
    tickets = store.list_tickets(status="Open")
    
    if priority:
        tickets = [t for t in tickets if t.get("priority") == priority]
    
    return {
        "queue": tickets,
        "total": len(tickets)
    }


@router.post("/tickets/{ticket_id}/assign")
async def assign_ticket(
    ticket_id: str,
    request: dict,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Assign ticket to an admin (admin only)
    """
    ticket = store.get_ticket(ticket_id)
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found"
        )
    
    # Get assigned user
    assigned_user_id = request.get("assigned_to_user_id")
    if assigned_user_id:
        assigned_user = store.get_user_by_id(assigned_user_id)
        if not assigned_user or assigned_user.get("role") != "ADMIN":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Admin user not found"
            )
    
    # Update ticket
    updates = {
        "assigned_to_user_id": assigned_user_id or current_user.user_id,
        "status": "In Progress"
    }
    
    updated_ticket = store.update_ticket(ticket_id, updates)
    
    store.log_audit(
        current_user.user_id,
        "ASSIGN_TICKET",
        "ticket",
        ticket_id,
        details=f"assigned_to={assigned_user_id or current_user.user_id}"
    )
    
    return {"ticket": updated_ticket}


@router.post("/tickets/{ticket_id}/close")
async def close_ticket(
    ticket_id: str,
    request: dict,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Close a ticket with resolution note (admin only).
    Automatically creates a visible response so the user sees it in their thread.
    """
    ticket = store.get_ticket(ticket_id)
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found"
        )

    resolution = request.get("resolution", "").strip()

    # Save resolution + status
    updated_ticket = store.update_ticket(ticket_id, {
        "status": "Closed",
        "resolution": resolution
    })

    # Auto-create a response message so user sees it in the thread
    if resolution:
        store.add_ticket_response(
            ticket_id=ticket_id,
            admin_id=current_user.user_id,
            message=f"✅ Ticket closed — Resolution: {resolution}"
        )

    store.log_audit(current_user.user_id, "CLOSE_TICKET", "ticket", ticket_id)

    return {"ticket": updated_ticket}


# ========== DELETE ENDPOINTS (ADMIN ONLY) ==========

@router.delete("/tickets/{ticket_id}")
async def delete_ticket(
    ticket_id: str,
    current_user: TokenData = Depends(get_admin_user)
):
    """Delete a ticket and all its responses (admin only)"""
    ticket = store.get_ticket(ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    deleted = store.delete_ticket(ticket_id)
    if not deleted:
        raise HTTPException(status_code=500, detail="Failed to delete ticket")

    store.log_audit(current_user.user_id, "DELETE_TICKET", "ticket", ticket_id)
    return {"status": "deleted", "ticket_id": ticket_id}


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: str,
    current_user: TokenData = Depends(get_admin_user)
):
    """Delete a user account (admin only). Cannot delete yourself."""
    if user_id == current_user.user_id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")

    user = store.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    deleted = store.delete_user(user_id)
    if not deleted:
        raise HTTPException(status_code=500, detail="Failed to delete user")

    store.log_audit(current_user.user_id, "DELETE_USER", "user", user_id,
                    details=f"Deleted user: {user.get('email')}")
    return {"status": "deleted", "user_id": user_id}
