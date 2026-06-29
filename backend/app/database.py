import sqlite3
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import uuid


def utc_now() -> str:
    return datetime.utcnow().isoformat(timespec="seconds") + "Z"

def generate_id(prefix: str = "") -> str:
    """Generate a unique ID"""
    uid = str(uuid.uuid4()).replace("-", "")[:12]
    return f"{prefix}-{uid}" if prefix else uid


class SupportStore:
    def __init__(self, db_path: Optional[Path] = None) -> None:
        base_dir = Path(__file__).resolve().parents[1]
        self.data_dir = base_dir / "data"
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = db_path or self.data_dir / "supportdesk.db"
        self.init_schema()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path)
        connection.row_factory = sqlite3.Row
        return connection

    def init_schema(self) -> None:
        with self._connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    full_name TEXT,
                    role TEXT NOT NULL DEFAULT 'USER',
                    is_active BOOLEAN NOT NULL DEFAULT 1,
                    last_login TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    refresh_token TEXT NOT NULL,
                    ip_address TEXT,
                    user_agent TEXT,
                    expires_at TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id)
                );

                CREATE TABLE IF NOT EXISTS conversations (
                    id TEXT PRIMARY KEY,
                    user_id TEXT,
                    title TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id)
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    provider TEXT,
                    model TEXT,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (conversation_id) REFERENCES conversations(id)
                );

                CREATE TABLE IF NOT EXISTS tickets (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT,
                    user_id TEXT,
                    subject TEXT NOT NULL,
                    description TEXT NOT NULL,
                    category TEXT NOT NULL,
                    priority TEXT NOT NULL,
                    status TEXT NOT NULL,
                    user_email TEXT,
                    assignee TEXT,
                    assigned_to_user_id TEXT,
                    resolution TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (conversation_id) REFERENCES conversations(id),
                    FOREIGN KEY (user_id) REFERENCES users(id),
                    FOREIGN KEY (assigned_to_user_id) REFERENCES users(id)
                );

                CREATE TABLE IF NOT EXISTS ticket_responses (
                    id TEXT PRIMARY KEY,
                    ticket_id TEXT NOT NULL,
                    admin_id TEXT NOT NULL,
                    message TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (ticket_id) REFERENCES tickets(id),
                    FOREIGN KEY (admin_id) REFERENCES users(id)
                );

                CREATE TABLE IF NOT EXISTS audit_logs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT,
                    action TEXT NOT NULL,
                    resource_type TEXT,
                    resource_id TEXT,
                    details TEXT,
                    ip_address TEXT,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id)
                );

                CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
                CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);
                CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
                CREATE INDEX IF NOT EXISTS idx_tickets_user_id ON tickets(user_id);
                CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
                CREATE INDEX IF NOT EXISTS idx_tickets_priority ON tickets(priority);
                CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
                CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
                """
            )

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
        return dict(row)

    def create_or_touch_conversation(self, conversation_id: str, title: str) -> Dict[str, Any]:
        now = utc_now()
        with self._connect() as connection:
            existing = connection.execute(
                "SELECT * FROM conversations WHERE id = ?",
                (conversation_id,),
            ).fetchone()
            if existing is None:
                connection.execute(
                    """
                    INSERT INTO conversations (id, title, created_at, updated_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (conversation_id, title, now, now),
                )
            else:
                connection.execute(
                    "UPDATE conversations SET updated_at = ? WHERE id = ?",
                    (now, conversation_id),
                )
            row = connection.execute(
                "SELECT * FROM conversations WHERE id = ?",
                (conversation_id,),
            ).fetchone()
        return self._row_to_dict(row)

    def add_message(
        self,
        message_id: str,
        conversation_id: str,
        role: str,
        content: str,
        provider: Optional[str] = None,
        model: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = utc_now()
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO messages (id, conversation_id, role, content, provider, model, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (message_id, conversation_id, role, content, provider, model, now),
            )
            connection.execute(
                "UPDATE conversations SET updated_at = ? WHERE id = ?",
                (now, conversation_id),
            )
            row = connection.execute(
                "SELECT * FROM messages WHERE id = ?",
                (message_id,),
            ).fetchone()
        return self._row_to_dict(row)

    def list_conversations(self) -> List[Dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT
                    c.*,
                    (
                        SELECT content
                        FROM messages m
                        WHERE m.conversation_id = c.id
                        ORDER BY m.created_at DESC
                        LIMIT 1
                    ) AS last_message,
                    (
                        SELECT COUNT(*)
                        FROM messages m
                        WHERE m.conversation_id = c.id
                    ) AS message_count
                FROM conversations c
                ORDER BY c.updated_at DESC
                """
            ).fetchall()
        return [self._row_to_dict(row) for row in rows]

    def get_conversation(self, conversation_id: str) -> Optional[Dict[str, Any]]:
        with self._connect() as connection:
            conversation = connection.execute(
                "SELECT * FROM conversations WHERE id = ?",
                (conversation_id,),
            ).fetchone()
            if conversation is None:
                return None
            messages = connection.execute(
                """
                SELECT *
                FROM messages
                WHERE conversation_id = ?
                ORDER BY created_at ASC
                """,
                (conversation_id,),
            ).fetchall()
        result = self._row_to_dict(conversation)
        result["messages"] = [self._row_to_dict(row) for row in messages]
        return result

    def get_messages(self, conversation_id: str) -> List[Dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT *
                FROM messages
                WHERE conversation_id = ?
                ORDER BY created_at ASC
                """,
                (conversation_id,),
            ).fetchall()
        return [self._row_to_dict(row) for row in rows]

    def delete_conversation(self, conversation_id: str) -> bool:
        with self._connect() as connection:
            existing = connection.execute(
                "SELECT id FROM conversations WHERE id = ?",
                (conversation_id,),
            ).fetchone()
            if existing is None:
                return False
            connection.execute("DELETE FROM messages WHERE conversation_id = ?", (conversation_id,))
            connection.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,))
        return True

    def create_ticket(
        self,
        ticket_id: str,
        subject: str,
        description: str,
        category: str,
        priority: str,
        conversation_id: Optional[str] = None,
        user_email: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = utc_now()
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO tickets (
                    id, conversation_id, subject, description, category, priority, status,
                    user_email, assignee, resolution, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ticket_id,
                    conversation_id,
                    subject,
                    description,
                    category,
                    priority,
                    "Open",
                    user_email,
                    "Service Desk",
                    "",
                    now,
                    now,
                ),
            )
            row = connection.execute(
                "SELECT * FROM tickets WHERE id = ?",
                (ticket_id,),
            ).fetchone()
        return self._row_to_dict(row)

    def list_tickets(self, status: Optional[str] = None) -> List[Dict[str, Any]]:
        query = "SELECT * FROM tickets"
        values: tuple = ()
        if status and status != "All":
            query += " WHERE status = ?"
            values = (status,)
        query += """
            ORDER BY
                CASE priority
                    WHEN 'Critical' THEN 1
                    WHEN 'High' THEN 2
                    WHEN 'Medium' THEN 3
                    ELSE 4
                END,
                updated_at DESC
        """
        with self._connect() as connection:
            rows = connection.execute(query, values).fetchall()
        return [self._row_to_dict(row) for row in rows]

    def get_ticket(self, ticket_id: str) -> Optional[Dict[str, Any]]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM tickets WHERE id = ?",
                (ticket_id,),
            ).fetchone()
        return self._row_to_dict(row) if row else None

    def update_ticket(self, ticket_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        allowed = {"status", "priority", "category", "assignee", "resolution", "user_email", "subject", "description"}
        clean_updates = {
            key: value
            for key, value in updates.items()
            if key in allowed and value is not None
        }
        if not clean_updates:
            return self.get_ticket(ticket_id)

        clean_updates["updated_at"] = utc_now()
        assignments = ", ".join(f"{key} = ?" for key in clean_updates)
        values = list(clean_updates.values()) + [ticket_id]

        with self._connect() as connection:
            existing = connection.execute(
                "SELECT id FROM tickets WHERE id = ?",
                (ticket_id,),
            ).fetchone()
            if existing is None:
                return None
            connection.execute(
                f"UPDATE tickets SET {assignments} WHERE id = ?",
                values,
            )
            row = connection.execute(
                "SELECT * FROM tickets WHERE id = ?",
                (ticket_id,),
            ).fetchone()
        return self._row_to_dict(row)

    def stats(self) -> Dict[str, Any]:
        with self._connect() as connection:
            status_rows = connection.execute(
                "SELECT status, COUNT(*) AS total FROM tickets GROUP BY status"
            ).fetchall()
            priority_rows = connection.execute(
                "SELECT priority, COUNT(*) AS total FROM tickets GROUP BY priority"
            ).fetchall()
            total_conversations = connection.execute(
                "SELECT COUNT(*) AS total FROM conversations"
            ).fetchone()["total"]
            total_messages = connection.execute(
                "SELECT COUNT(*) AS total FROM messages"
            ).fetchone()["total"]
        return {
            "tickets_by_status": {row["status"]: row["total"] for row in status_rows},
            "tickets_by_priority": {row["priority"]: row["total"] for row in priority_rows},
            "total_conversations": total_conversations,
            "total_messages": total_messages,
        }



    # ========== USER MANAGEMENT ==========
    
    def create_user(
        self,
        email: str,
        password_hash: str,
        full_name: Optional[str] = None,
        role: str = "USER"
    ) -> Optional[Dict[str, Any]]:
        """Create a new user"""
        now = utc_now()
        user_id = f"USR-{generate_id()}"
        
        try:
            with self._connect() as connection:
                connection.execute(
                    """
                    INSERT INTO users (id, email, password_hash, full_name, role, is_active, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    (user_id, email, password_hash, full_name, role, now, now),
                )
                row = connection.execute(
                    "SELECT id, email, full_name, role, is_active, created_at FROM users WHERE id = ?",
                    (user_id,),
                ).fetchone()
            return self._row_to_dict(row) if row else None
        except sqlite3.IntegrityError:
            return None  # Email already exists

    def get_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        """Get user by email with password hash"""
        with self._connect() as connection:
            row = connection.execute(
                "SELECT id, email, password_hash, full_name, role, is_active, last_login, created_at FROM users WHERE email = ?",
                (email,),
            ).fetchone()
        return self._row_to_dict(row) if row else None

    def get_user_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        """Get user by ID"""
        with self._connect() as connection:
            row = connection.execute(
                "SELECT id, email, full_name, role, is_active, last_login, created_at, updated_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        return self._row_to_dict(row) if row else None

    def list_users(self, role: Optional[str] = None) -> List[Dict[str, Any]]:
        """List all users, optionally filtered by role"""
        query = "SELECT id, email, full_name, role, is_active, last_login, created_at FROM users"
        values: tuple = ()
        
        if role:
            query += " WHERE role = ?"
            values = (role,)
        
        query += " ORDER BY created_at DESC"
        
        with self._connect() as connection:
            rows = connection.execute(query, values).fetchall()
        return [self._row_to_dict(row) for row in rows]

    def update_user(self, user_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Update user information"""
        allowed = {"full_name", "role", "is_active", "password_hash"}
        clean_updates = {
            key: value
            for key, value in updates.items()
            if key in allowed and value is not None
        }
        
        if not clean_updates:
            return self.get_user_by_id(user_id)
        
        clean_updates["updated_at"] = utc_now()
        assignments = ", ".join(f"{key} = ?" for key in clean_updates)
        values = list(clean_updates.values()) + [user_id]
        
        with self._connect() as connection:
            connection.execute(
                f"UPDATE users SET {assignments} WHERE id = ?",
                values,
            )
            row = connection.execute(
                "SELECT id, email, full_name, role, is_active, last_login, created_at, updated_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        return self._row_to_dict(row) if row else None

    def update_last_login(self, user_id: str) -> None:
        """Update user's last login timestamp"""
        now = utc_now()
        with self._connect() as connection:
            connection.execute(
                "UPDATE users SET last_login = ? WHERE id = ?",
                (now, user_id),
            )

    def create_session(
        self,
        user_id: str,
        refresh_token: str,
        ip_address: Optional[str] = None,
        user_agent: Optional[str] = None,
        expires_in_days: int = 7
    ) -> Dict[str, Any]:
        """Create a new session"""
        now = utc_now()
        session_id = f"SES-{generate_id()}"
        expires_at = datetime.utcnow() + timedelta(days=expires_in_days)
        expires_at_str = expires_at.isoformat(timespec="seconds") + "Z"
        
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO sessions (id, user_id, refresh_token, ip_address, user_agent, expires_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (session_id, user_id, refresh_token, ip_address, user_agent, expires_at_str, now),
            )
            row = connection.execute(
                "SELECT id, user_id, expires_at, created_at FROM sessions WHERE id = ?",
                (session_id,),
            ).fetchone()
        return self._row_to_dict(row) if row else {}

    def get_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Get session by ID"""
        with self._connect() as connection:
            row = connection.execute(
                "SELECT id, user_id, refresh_token, expires_at, created_at FROM sessions WHERE id = ?",
                (session_id,),
            ).fetchone()
        return self._row_to_dict(row) if row else None

    def delete_session(self, session_id: str) -> bool:
        """Delete a session"""
        with self._connect() as connection:
            cursor = connection.execute(
                "DELETE FROM sessions WHERE id = ?",
                (session_id,),
            )
        return cursor.rowcount > 0

    def log_audit(
        self,
        user_id: Optional[str],
        action: str,
        resource_type: Optional[str] = None,
        resource_id: Optional[str] = None,
        details: Optional[str] = None,
        ip_address: Optional[str] = None
    ) -> None:
        """Log an audit event"""
        now = utc_now()
        audit_id = f"AUD-{generate_id()}"
        
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO audit_logs (id, user_id, action, resource_type, resource_id, details, ip_address, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (audit_id, user_id, action, resource_type, resource_id, details, ip_address, now),
            )

    def get_audit_logs(self, user_id: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
        """Get audit logs, optionally filtered by user"""
        query = "SELECT id, user_id, action, resource_type, resource_id, details, created_at FROM audit_logs"
        values: tuple = ()
        
        if user_id:
            query += " WHERE user_id = ?"
            values = (user_id,)
        
        query += " ORDER BY created_at DESC LIMIT ?"
        
        with self._connect() as connection:
            rows = connection.execute(query, values + (limit,)).fetchall()
        return [self._row_to_dict(row) for row in rows]

    # ========== TICKET RESPONSES ==========
    
    def add_ticket_response(
        self,
        ticket_id: str,
        admin_id: str,
        message: str
    ) -> Dict[str, Any]:
        """Add a response to a ticket from an admin"""
        now = utc_now()
        response_id = f"RES-{generate_id()}"
        
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO ticket_responses (id, ticket_id, admin_id, message, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (response_id, ticket_id, admin_id, message, now),
            )
            # Update ticket's updated_at
            connection.execute(
                "UPDATE tickets SET updated_at = ? WHERE id = ?",
                (now, ticket_id),
            )
            row = connection.execute(
                "SELECT id, ticket_id, admin_id, message, created_at FROM ticket_responses WHERE id = ?",
                (response_id,),
            ).fetchone()
        return self._row_to_dict(row) if row else {}

    def get_ticket_responses(self, ticket_id: str) -> List[Dict[str, Any]]:
        """Get all responses for a ticket"""
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT tr.id, tr.ticket_id, tr.admin_id, tr.message, tr.created_at,
                       u.email as admin_email, u.full_name as admin_name
                FROM ticket_responses tr
                JOIN users u ON tr.admin_id = u.id
                WHERE tr.ticket_id = ?
                ORDER BY tr.created_at ASC
                """,
                (ticket_id,),
            ).fetchall()
        return [self._row_to_dict(row) for row in rows]

    # ========== CONVERSATION UPDATES ==========
    
    def create_or_touch_conversation(
        self,
        conversation_id: str,
        title: str,
        user_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Create or update conversation"""
        now = utc_now()
        with self._connect() as connection:
            existing = connection.execute(
                "SELECT * FROM conversations WHERE id = ?",
                (conversation_id,),
            ).fetchone()
            if existing is None:
                connection.execute(
                    """
                    INSERT INTO conversations (id, user_id, title, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (conversation_id, user_id, title, now, now),
                )
            else:
                connection.execute(
                    "UPDATE conversations SET updated_at = ? WHERE id = ?",
                    (now, conversation_id),
                )
            row = connection.execute(
                "SELECT * FROM conversations WHERE id = ?",
                (conversation_id,),
            ).fetchone()
        return self._row_to_dict(row)

    # ========== UPDATED TICKET METHODS ==========
    
    def create_ticket(
        self,
        ticket_id: str,
        subject: str,
        description: str,
        category: str,
        priority: str,
        conversation_id: Optional[str] = None,
        user_id: Optional[str] = None,
        user_email: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Create a new ticket"""
        now = utc_now()
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO tickets (
                    id, conversation_id, user_id, subject, description, category, priority, status,
                    user_email, assignee, assigned_to_user_id, resolution, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ticket_id,
                    conversation_id,
                    user_id,
                    subject,
                    description,
                    category,
                    priority,
                    "Open",
                    user_email,
                    "Service Desk",
                    None,
                    "",
                    now,
                    now,
                ),
            )
            row = connection.execute(
                "SELECT * FROM tickets WHERE id = ?",
                (ticket_id,),
            ).fetchone()
        return self._row_to_dict(row)

    def get_ticket(self, ticket_id: str) -> Optional[Dict[str, Any]]:
        """Get ticket with responses and user info"""
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT t.*, u.email as user_full_email, u.full_name as user_full_name
                FROM tickets t
                LEFT JOIN users u ON t.user_id = u.id
                WHERE t.id = ?
                """,
                (ticket_id,),
            ).fetchone()
        return self._row_to_dict(row) if row else None

    def list_tickets(
        self,
        status: Optional[str] = None,
        user_id: Optional[str] = None,
        assigned_to_user_id: Optional[str] = None,
        sort_by: str = "newest"
    ) -> List[Dict[str, Any]]:
        """List tickets with optional filtering"""
        query = """
            SELECT t.*, u.email as user_full_email, u.full_name as user_full_name
            FROM tickets t
            LEFT JOIN users u ON t.user_id = u.id
            WHERE 1=1
        """
        values: list = []

        if status and status != "All":
            query += " AND t.status = ?"
            values.append(status)

        if user_id:
            query += " AND t.user_id = ?"
            values.append(user_id)

        if assigned_to_user_id:
            query += " AND t.assigned_to_user_id = ?"
            values.append(assigned_to_user_id)

        # Always newest first — critical tickets bubble up only when same age
        query += " ORDER BY t.created_at DESC"

        with self._connect() as connection:
            rows = connection.execute(query, values).fetchall()
        return [self._row_to_dict(row) for row in rows]

    def update_ticket(self, ticket_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Update ticket"""
        allowed = {"status", "priority", "category", "assignee", "assigned_to_user_id", "resolution", "user_email", "subject", "description"}
        clean_updates = {
            key: value
            for key, value in updates.items()
            if key in allowed and value is not None
        }
        
        if not clean_updates:
            return self.get_ticket(ticket_id)
        
        clean_updates["updated_at"] = utc_now()
        assignments = ", ".join(f"{key} = ?" for key in clean_updates)
        values = list(clean_updates.values()) + [ticket_id]
        
        with self._connect() as connection:
            existing = connection.execute(
                "SELECT id FROM tickets WHERE id = ?",
                (ticket_id,),
            ).fetchone()
            if existing is None:
                return None
            connection.execute(
                f"UPDATE tickets SET {assignments} WHERE id = ?",
                values,
            )
            row = connection.execute(
                """
                SELECT t.*, u.email as user_full_email, u.full_name as user_full_name
                FROM tickets t
                LEFT JOIN users u ON t.user_id = u.id
                WHERE t.id = ?
                """,
                (ticket_id,),
            ).fetchone()
        return self._row_to_dict(row) if row else None



    def delete_ticket(self, ticket_id: str) -> bool:
        """Delete a ticket and all its responses"""
        with self._connect() as connection:
            existing = connection.execute(
                "SELECT id FROM tickets WHERE id = ?", (ticket_id,)
            ).fetchone()
            if existing is None:
                return False
            connection.execute("DELETE FROM ticket_responses WHERE ticket_id = ?", (ticket_id,))
            connection.execute("DELETE FROM tickets WHERE id = ?", (ticket_id,))
        return True

    def delete_user(self, user_id: str) -> bool:
        """Delete a user account. Also nullifies their tickets (keeps tickets, removes owner link)."""
        with self._connect() as connection:
            existing = connection.execute(
                "SELECT id FROM users WHERE id = ?", (user_id,)
            ).fetchone()
            if existing is None:
                return False
            # Keep tickets but remove ownership link
            connection.execute(
                "UPDATE tickets SET user_id = NULL WHERE user_id = ?", (user_id,)
            )
            # Delete sessions
            connection.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
            # Delete audit logs for this user
            connection.execute("DELETE FROM audit_logs WHERE user_id = ?", (user_id,))
            # Delete the user
            connection.execute("DELETE FROM users WHERE id = ?", (user_id,))
        return True
