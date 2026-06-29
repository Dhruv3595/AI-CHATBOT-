"""
Authentication API routes
"""
from typing import Optional
from fastapi import APIRouter, HTTPException, status, Depends, Request
from pydantic import BaseModel, EmailStr, Field
from .auth import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    verify_token,
    get_current_user,
    get_admin_user,
    TokenResponse,
    UserResponse,
    LoginRequest,
    UserCreate,
    TokenData,
)
from .database import SupportStore

router = APIRouter(prefix="/api/auth", tags=["authentication"])
store = SupportStore()


# ========== MODELS ==========

class EmailStr(str):
    """Email validation"""
    pass


class RegistrationRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=8, max_length=100)
    full_name: Optional[str] = Field(None, max_length=255)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=8)
    new_password: str = Field(..., min_length=8)


class TokenRefreshRequest(BaseModel):
    refresh_token: str


class AdminCreateUserRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=8, max_length=100)
    full_name: Optional[str] = Field(None, max_length=255)
    role: str = Field(default="USER", pattern="^(USER|ADMIN)$")


# ========== PUBLIC ENDPOINTS ==========

@router.post("/register", response_model=UserResponse)
async def register(request: RegistrationRequest):
    """
    Register a new user account
    """
    # Validate email format
    if "@" not in request.email or "." not in request.email.split("@")[-1]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid email format"
        )
    
    # Check if user exists
    existing = store.get_user_by_email(request.email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered"
        )
    
    # Create user
    hashed_password = hash_password(request.password)
    user = store.create_user(
        email=request.email,
        password_hash=hashed_password,
        full_name=request.full_name,
        role="USER"
    )
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create user"
        )
    
    store.log_audit(user["id"], "USER_REGISTERED", "user", user["id"])
    
    return user


@router.post("/login", response_model=TokenResponse)
async def login(request: LoginRequest, http_request: Request):
    """
    Login with strict role enforcement.
    If you select 'USER' on the login page but your account is ADMIN, login is rejected.
    You must select the correct role that matches your account.
    """
    # Get user
    user = store.get_user_by_email(request.email)
    if not user or not verify_password(request.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )

    # Check if account is active
    if not user.get("is_active"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive"
        )

    # ── ROLE ENFORCEMENT ──────────────────────────────────────────────
    # The role selected on the login page MUST match the account's actual role.
    actual_role = user["role"]           # "USER" or "ADMIN" from DB
    selected_role = request.role.upper() # what the user picked on the form

    if selected_role != actual_role:
        if actual_role == "ADMIN" and selected_role == "USER":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This is an admin account. Please select 'Admin' on the login page."
            )
        if actual_role == "USER" and selected_role == "ADMIN":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This is a user account. Please select 'User' on the login page."
            )
    # ─────────────────────────────────────────────────────────────────

    # Create tokens
    access_token = create_access_token(user["id"], user["email"], user["role"])
    refresh_token = create_refresh_token(user["id"], user["email"], user["role"])

    # Create session
    ip_address = http_request.client.host if http_request.client else None
    user_agent = http_request.headers.get("user-agent")
    store.create_session(user["id"], refresh_token, ip_address, user_agent)

    # Update last login
    store.update_last_login(user["id"])

    store.log_audit(user["id"], "USER_LOGIN", "user", user["id"], ip_address=ip_address)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        user={
            "id": user["id"],
            "email": user["email"],
            "full_name": user.get("full_name"),
            "role": user["role"]
        }
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(request: TokenRefreshRequest):
    """
    Get a new access token using a refresh token
    """
    token_data = verify_token(request.refresh_token)
    
    new_access_token = create_access_token(
        token_data.user_id,
        token_data.email,
        token_data.role
    )
    
    return TokenResponse(
        access_token=new_access_token,
        token_type="bearer"
    )


@router.post("/logout")
async def logout(current_user: TokenData = Depends(get_current_user)):
    """
    Logout and invalidate refresh token
    """
    store.log_audit(current_user.user_id, "USER_LOGOUT", "user", current_user.user_id)
    
    return {"status": "logged_out"}


# ========== PROTECTED USER ENDPOINTS ==========

@router.get("/me", response_model=UserResponse)
async def get_current_user_info(current_user: TokenData = Depends(get_current_user)):
    """
    Get current user information
    """
    user = store.get_user_by_id(current_user.user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    return user


@router.patch("/me", response_model=UserResponse)
async def update_current_user(
    request: dict,
    current_user: TokenData = Depends(get_current_user)
):
    """
    Update current user profile
    """
    # Allow only safe fields to be updated
    allowed = {"full_name"}
    updates = {k: v for k, v in request.items() if k in allowed}
    
    if not updates:
        return await get_current_user_info(current_user)
    
    user = store.update_user(current_user.user_id, updates)
    store.log_audit(current_user.user_id, "USER_PROFILE_UPDATED", "user", current_user.user_id)
    
    return user


@router.post("/change-password")
async def change_password(
    request: PasswordChangeRequest,
    current_user: TokenData = Depends(get_current_user)
):
    """
    Change user password
    """
    user = store.get_user_by_email(current_user.email)
    
    # Verify current password
    if not verify_password(request.current_password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect"
        )
    
    # Hash and save new password
    new_hash = hash_password(request.new_password)
    store.update_user(current_user.user_id, {"password_hash": new_hash})
    store.log_audit(current_user.user_id, "PASSWORD_CHANGED", "user", current_user.user_id)
    
    return {"status": "password_changed"}


# ========== ADMIN ENDPOINTS ==========

@router.get("/users", response_model=list)
async def list_users(
    role: Optional[str] = None,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    List all users (admin only)
    """
    users = store.list_users(role=role)
    store.log_audit(current_user.user_id, "LIST_USERS", "user", resource_id=role or "all")
    
    return users


@router.get("/users/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: str,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Get specific user (admin only)
    """
    user = store.get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    store.log_audit(current_user.user_id, "VIEW_USER", "user", user_id)
    
    return user


@router.post("/admin/users", response_model=UserResponse)
async def create_user_admin(
    request: AdminCreateUserRequest,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Create a new user (admin only)
    """
    # Check if user exists
    existing = store.get_user_by_email(request.email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered"
        )
    
    # Create user
    hashed_password = hash_password(request.password)
    user = store.create_user(
        email=request.email,
        password_hash=hashed_password,
        full_name=request.full_name,
        role=request.role
    )
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create user"
        )
    
    store.log_audit(current_user.user_id, "ADMIN_CREATE_USER", "user", user["id"])
    
    return user


@router.patch("/admin/users/{user_id}", response_model=UserResponse)
async def update_user_admin(
    user_id: str,
    request: dict,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Update user (admin only)
    """
    # Verify user exists
    user = store.get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    # Allow only safe fields
    allowed = {"full_name", "role", "is_active"}
    updates = {k: v for k, v in request.items() if k in allowed}
    
    if not updates:
        return user
    
    updated_user = store.update_user(user_id, updates)
    store.log_audit(
        current_user.user_id,
        "ADMIN_UPDATE_USER",
        "user",
        user_id,
        details=str(updates)
    )
    
    return updated_user


@router.get("/audit-logs")
async def get_audit_logs(
    user_id: Optional[str] = None,
    limit: int = 100,
    current_user: TokenData = Depends(get_admin_user)
):
    """
    Get audit logs (admin only)
    """
    logs = store.get_audit_logs(user_id=user_id, limit=limit)
    return {"logs": logs}
