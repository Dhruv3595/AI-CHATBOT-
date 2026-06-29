import React, { useState, useEffect, useRef } from "react";
import {
  Users, Ticket, Activity, RefreshCw, Send, CheckCircle2,
  Clock, AlertTriangle, MessageSquare, LogOut,
  Inbox, BarChart2, ChevronRight, XCircle, Trash2,
} from "lucide-react";
import { useAuth } from "./AuthContext";

const STATUSES = ["Open", "In Progress", "Waiting", "Resolved", "Closed"];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];

function formatDate(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d)) return dateStr;
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(d);
}

function isNewTicket(createdAt) {
  if (!createdAt) return false;
  return (Date.now() - new Date(createdAt).getTime()) / 60000 <= 60;
}

function timeAgo(dateStr) {
  if (!dateStr) return "—";
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function StatusBadge({ status }) {
  const cls = status?.toLowerCase().replace(/\s+/g, "-") || "open";
  return <span className={`status-badge ${cls}`}>{status}</span>;
}

function PriorityBadge({ priority }) {
  return <span className={`priority-badge ${priority?.toLowerCase()}`}>{priority}</span>;
}

// Sidebar nav item counts
const NAV_TABS = [
  { id: "dashboard", label: "Dashboard", icon: <BarChart2 size={17} />, filter: null },
  { id: "all",        label: "All Tickets",  icon: <Ticket size={17} />,   filter: "All" },
  { id: "open",       label: "Open",         icon: <Inbox size={17} />,    filter: "Open" },
  { id: "inprogress", label: "In Progress",  icon: <Activity size={17} />, filter: "In Progress" },
  { id: "waiting",    label: "Waiting",      icon: <Clock size={17} />,    filter: "Waiting" },
  { id: "resolved",   label: "Resolved",     icon: <CheckCircle2 size={17} />, filter: "Resolved" },
  { id: "closed",     label: "Closed",       icon: <XCircle size={17} />,  filter: "Closed" },
];

export default function AdminPanel({ onSwitchToChat }) {
  const { api, user, logout } = useAuth();
  const [tab, setTab] = useState("dashboard");
  const [tickets, setTickets] = useState([]);
  const [stats, setStats] = useState({});
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [responses, setResponses] = useState([]);
  const [responseMessage, setResponseMessage] = useState("");
  const [resolutionText, setResolutionText] = useState("");
  const [sending, setSending] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoaded, setAuditLoaded] = useState(false);
  const responseEndRef = useRef(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  // confirmDialog = { type: "ticket"|"user", id, label }

  useEffect(() => { loadDashboard(); }, []);
  useEffect(() => { responseEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [responses]);

  // Count per status for sidebar badges
  const countByStatus = (status) => tickets.filter(t => t.status === status).length;

  // Filtered tickets based on active tab
  const currentFilter = NAV_TABS.find(t => t.id === tab)?.filter;
  const filteredTickets = currentFilter === "All" || currentFilter === null
    ? tickets
    : tickets.filter(t => t.status === currentFilter);

  const loadDashboard = async () => {
    setLoading(true);
    setError("");
    try {
      const [statsRes, ticketsRes, usersRes] = await Promise.all([
        api("/api/admin/stats"),
        api("/api/admin/tickets"),
        api("/api/auth/users"),
      ]);
      setStats(statsRes);
      setTickets(ticketsRes.tickets || []);
      setUsers(usersRes || []);
    } catch (err) {
      setError(err.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  };

  const loadTicketDetails = async (ticketId) => {
    setError("");
    try {
      const data = await api(`/api/admin/tickets/${ticketId}`);
      setSelectedTicket(data.ticket);
      setResponses(data.responses || []);
      setResponseMessage("");
      setResolutionText(data.ticket?.resolution || "");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTicketUpdate = async (ticketId, updates) => {
    try {
      const data = await api(`/api/admin/tickets/${ticketId}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      setTickets(prev => prev.map(t => t.id === ticketId ? { ...t, ...data.ticket } : t));
      if (selectedTicket?.id === ticketId) {
        setSelectedTicket(prev => ({ ...prev, ...data.ticket }));
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCloseTicket = async () => {
    if (!selectedTicket) return;
    try {
      await api(`/api/admin/tickets/${selectedTicket.id}/close`, {
        method: "POST",
        body: JSON.stringify({ resolution: resolutionText }),
      });
      // Update local state
      setTickets(prev => prev.map(t =>
        t.id === selectedTicket.id ? { ...t, status: "Closed", resolution: resolutionText } : t
      ));
      setStats(prev => ({
        ...prev,
        tickets_by_status: {
          ...prev.tickets_by_status,
          Open: Math.max(0, (prev.tickets_by_status?.Open || 0) - (selectedTicket.status === "Open" ? 1 : 0)),
          Closed: (prev.tickets_by_status?.Closed || 0) + 1,
        },
      }));
      // Go back to queue and show success
      setSelectedTicket(null);
      setResponses([]);
      setTab("closed"); // navigate to closed tab so admin can see it
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddResponse = async (e) => {
    e.preventDefault();
    if (!responseMessage.trim() || !selectedTicket) return;
    setSending(true);
    try {
      const data = await api(`/api/admin/tickets/${selectedTicket.id}/responses`, {
        method: "POST",
        body: JSON.stringify({ message: responseMessage }),
      });
      setResponses(prev => [...prev, data.response]);
      setResponseMessage("");
      if (selectedTicket.status === "Open") {
        await handleTicketUpdate(selectedTicket.id, { status: "In Progress" });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const loadAuditLogs = async () => {
    if (auditLoaded) return;
    try {
      const data = await api("/api/admin/users-activity");
      setAuditLogs(data.logs || []);
      setAuditLoaded(true);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteTicket = async (ticketId) => {
    try {
      await api(`/api/admin/tickets/${ticketId}`, { method: "DELETE" });
      setTickets(prev => prev.filter(t => t.id !== ticketId));
      // Update stats
      setStats(prev => ({
        ...prev,
        total_tickets: Math.max(0, (prev.total_tickets || 0) - 1),
      }));
      // If viewing the deleted ticket, go back
      if (selectedTicket?.id === ticketId) {
        setSelectedTicket(null);
        setResponses([]);
      }
      setConfirmDialog(null);
    } catch (err) {
      setError(err.message);
      setConfirmDialog(null);
    }
  };

  const handleDeleteUser = async (userId) => {
    try {
      await api(`/api/admin/users/${userId}`, { method: "DELETE" });
      setUsers(prev => prev.filter(u => u.id !== userId));
      setConfirmDialog(null);
    } catch (err) {
      setError(err.message);
      setConfirmDialog(null);
    }
  };

  const goToTab = (tabId) => {
    setTab(tabId);
    setSelectedTicket(null);
    setResponses([]);
    if (tabId === "activity") loadAuditLogs();
  };

  // ---- TICKET DETAIL ----
  const renderTicketDetail = () => (
    <div className="ticket-detail-pane">
      <button className="ticket-detail-back" onClick={() => { setSelectedTicket(null); setResponses([]); }}>
        ← Back to queue
      </button>

      <div className="ticket-detail-layout">
        <div className="ticket-detail-main">
          <div className="ticket-info-card">
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <StatusBadge status={selectedTicket.status} />
              <PriorityBadge priority={selectedTicket.priority} />
            </div>
            <h3>{selectedTicket.subject}</h3>
            <p>{selectedTicket.description}</p>
            <div className="ticket-info-meta">
              <span>🎫 {selectedTicket.id}</span>
              <span>📁 {selectedTicket.category}</span>
              <span>👤 {selectedTicket.user_full_email || selectedTicket.user_email || "Unknown"}</span>
              <span>🕐 {formatDate(selectedTicket.created_at)}</span>
            </div>
          </div>

          <div className="responses-card">
            <div className="responses-card-header">
              <MessageSquare size={15} />
              Admin Responses ({responses.length})
            </div>
            <div className="responses-thread">
              {responses.length === 0 ? (
                <div className="response-empty">No responses yet. Be the first to respond below.</div>
              ) : (
                responses.map(r => (
                  <div className="response-bubble" key={r.id}>
                    <div className="response-bubble-header">
                      <div className="response-bubble-admin">
                        <div className="response-bubble-avatar">
                          {(r.admin_name || r.admin_email || "A").charAt(0).toUpperCase()}
                        </div>
                        <span className="response-bubble-name">{r.admin_name || r.admin_email || "Admin"}</span>
                      </div>
                      <span className="response-bubble-time">{formatDate(r.created_at)}</span>
                    </div>
                    <p>{r.message}</p>
                  </div>
                ))
              )}
              <div ref={responseEndRef} />
            </div>

            <form className="response-compose" onSubmit={handleAddResponse}>
              <textarea
                value={responseMessage}
                onChange={e => setResponseMessage(e.target.value)}
                placeholder="Type your response to the user…"
                rows={3}
                disabled={sending}
                onKeyDown={e => { if (e.key === "Enter" && e.ctrlKey) handleAddResponse(e); }}
              />
              <div className="response-compose-actions">
                <span style={{ fontSize: 11, color: "#94a3b8", alignSelf: "center" }}>Ctrl+Enter to send</span>
                <button type="submit" className="admin-btn primary" disabled={sending || !responseMessage.trim()}>
                  <Send size={14} />
                  {sending ? "Sending…" : "Send Response"}
                </button>
              </div>
            </form>
          </div>
        </div>

        <div className="ticket-control-sidebar">
          <div className="control-card">
            <h4>🔧 Ticket Controls</h4>
            <div className="control-card-field">
              <label>Status</label>
              <select value={selectedTicket.status} onChange={e => handleTicketUpdate(selectedTicket.id, { status: e.target.value })}>
                {STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="control-card-field">
              <label>Priority</label>
              <select value={selectedTicket.priority} onChange={e => handleTicketUpdate(selectedTicket.id, { priority: e.target.value })}>
                {PRIORITIES.map(p => <option key={p}>{p}</option>)}
              </select>
            </div>
          </div>

          <div className="control-card">
            <h4>📝 Resolution Note</h4>
            <div className="control-card-field">
              <textarea
                value={resolutionText}
                onChange={e => setResolutionText(e.target.value)}
                rows={4}
                placeholder="Write resolution here. Visible to the user after closing."
              />
            </div>
            <button className="admin-btn success" style={{ width: "100%" }}
              onClick={() => handleTicketUpdate(selectedTicket.id, { resolution: resolutionText })}>
              💾 Save Note
            </button>
          </div>

          <div className="control-card">
            <h4>⚡ Quick Actions</h4>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button className="admin-btn secondary" style={{ width: "100%" }}
                onClick={() => handleTicketUpdate(selectedTicket.id, { status: "In Progress" })}>
                🔄 Mark In Progress
              </button>
              <button className="admin-btn success" style={{ width: "100%" }}
                onClick={handleCloseTicket}>
                ✅ Close Ticket
              </button>
              <button className="admin-btn danger" style={{ width: "100%" }}
                onClick={() => setConfirmDialog({ type: "ticket", id: selectedTicket.id, label: selectedTicket.id })}>
                <Trash2 size={14} /> Delete Ticket
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // ---- DASHBOARD ----
  const renderDashboard = () => (
    <div>
      <div className="admin-stats-row">
        {[
          { icon: "🎫", color: "blue",   label: "Total Tickets",  value: stats.total_tickets || 0,   sub: "All time" },
          { icon: "📬", color: "red",    label: "Open",           value: stats.tickets_by_status?.Open || 0, sub: "Need attention" },
          { icon: "🔄", color: "blue",   label: "In Progress",    value: stats.tickets_by_status?.["In Progress"] || 0, sub: "Being handled" },
          { icon: "✅", color: "green",  label: "Resolved/Closed",value: (stats.tickets_by_status?.Resolved || 0) + (stats.tickets_by_status?.Closed || 0), sub: "Completed" },
          { icon: "🚨", color: "orange", label: "Critical",       value: stats.tickets_by_priority?.Critical || 0, sub: "High priority" },
          { icon: "👥", color: "purple", label: "Total Users",    value: stats.total_users || 0,     sub: `${stats.total_admins || 0} admins` },
        ].map(s => (
          <div key={s.label} className="admin-stat-card">
            <div className={`admin-stat-icon ${s.color}`}>{s.icon}</div>
            <div className="admin-stat-info">
              <small>{s.label}</small>
              <strong>{s.value}</strong>
              <div className="stat-sub">{s.sub}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="admin-section">
        <div className="admin-section-header">
          <h3><Ticket size={16} /> Recent Tickets</h3>
          <button className="admin-btn secondary" onClick={() => goToTab("all")}>
            View all <ChevronRight size={14} />
          </button>
        </div>
        <div className="tickets-table">
          <div className="tickets-table-head">
            <span>Subject</span><span>Status</span><span>Priority</span>
            <span>Category</span><span>Created</span><span></span>
          </div>
          {(stats.recent_tickets || []).slice(0, 8).map(t => (
            <div key={t.id} className={`tickets-table-row ${isNewTicket(t.created_at) ? "ticket-row-new" : ""}`}
              onClick={() => { goToTab("all"); loadTicketDetails(t.id); }}>
              <div className="ticket-row-subject">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong>{t.subject}</strong>
                  {isNewTicket(t.created_at) && <span className="ticket-new-badge">NEW</span>}
                </div>
                <span>{t.id}</span>
              </div>
              <StatusBadge status={t.status} />
              <PriorityBadge priority={t.priority} />
              <span style={{ fontSize: 12, color: "#64748b" }}>{t.category}</span>
              <span style={{ fontSize: 12, color: isNewTicket(t.created_at) ? "#059669" : "#94a3b8", fontWeight: isNewTicket(t.created_at) ? 600 : 400 }}>{timeAgo(t.created_at)}</span>
              <ChevronRight size={14} style={{ color: "#cbd5e1" }} />
            </div>
          ))}
          {(!stats.recent_tickets || stats.recent_tickets.length === 0) && (
            <div style={{ padding: "32px", textAlign: "center", color: "#94a3b8" }}>
              <Inbox size={32} style={{ marginBottom: 8, opacity: 0.4 }} /><p>No tickets yet</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // ---- TICKET QUEUE ----
  const renderQueue = () => {
    if (selectedTicket) return renderTicketDetail();
    const label = NAV_TABS.find(t => t.id === tab)?.label || "All Tickets";
    return (
      <div className="admin-section">
        <div className="admin-section-header">
          <h3><Ticket size={16} /> {label} ({filteredTickets.length})</h3>
          <button className="admin-refresh-btn" onClick={loadDashboard}><RefreshCw size={13} /> Refresh</button>
        </div>
        {filteredTickets.length === 0 ? (
          <div style={{ padding: "48px", textAlign: "center", color: "#94a3b8" }}>
            <Inbox size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
            <p style={{ fontSize: 15, fontWeight: 600 }}>No tickets in this category</p>
          </div>
        ) : (
          <div className="tickets-table">
            <div className="tickets-table-head">
              <span>Subject</span><span>Status</span><span>Priority</span>
              <span>User</span><span>Created</span><span></span>
            </div>
            {filteredTickets.map(t => {
              const fresh = isNewTicket(t.created_at);
              return (
                <div key={t.id} className={`tickets-table-row ${fresh ? "ticket-row-new" : ""}`}
                  onClick={() => loadTicketDetails(t.id)}>
                  <div className="ticket-row-subject">
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong>{t.subject}</strong>
                      {fresh && <span className="ticket-new-badge">NEW</span>}
                    </div>
                    <span>{t.id} · {t.category}</span>
                  </div>
                  <StatusBadge status={t.status} />
                  <PriorityBadge priority={t.priority} />
                  <span style={{ fontSize: 12, color: "#64748b" }}>{t.user_full_email || t.user_email || "—"}</span>
                  <span style={{ fontSize: 12, color: fresh ? "#059669" : "#94a3b8", fontWeight: fresh ? 600 : 400 }}>{timeAgo(t.created_at)}</span>
                  {/* Delete button — stop propagation so it doesn't open the ticket */}
                  <button
                    className="row-delete-btn"
                    title="Delete ticket"
                    onClick={e => {
                      e.stopPropagation();
                      setConfirmDialog({ type: "ticket", id: t.id, label: t.id });
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // ---- USERS ----
  const renderUsers = () => (
    <div className="admin-section">
      <div className="admin-section-header">
        <h3><Users size={16} /> User Management ({users.length})</h3>
      </div>
      <div className="admin-users-table">
        <div className="admin-users-head">
          <span>User</span><span>Full Name</span><span>Role</span><span>Last Login</span><span>Status</span><span></span>
        </div>
        {users.length === 0
          ? <div style={{ padding: "32px", textAlign: "center", color: "#94a3b8" }}>No users found</div>
          : users.map(u => (
            <div key={u.id} className="admin-users-row">
              <div className="user-email-cell">
                <div className={`user-avatar-small ${u.role === "ADMIN" ? "admin-avatar" : "user-avatar-bg"}`}>
                  {u.email.charAt(0).toUpperCase()}
                </div>
                <div className="user-email-info">
                  <strong>{u.email}</strong>
                  <span>ID: {u.id?.slice(0, 10)}…</span>
                </div>
              </div>
              <span style={{ fontSize: 13, color: "#374151" }}>{u.full_name || "—"}</span>
              <span className={`role-pill ${u.role?.toLowerCase()}`}>{u.role}</span>
              <span style={{ fontSize: 12, color: "#64748b" }}>{formatDate(u.last_login) || "Never"}</span>
              <span className={`user-status-dot ${u.is_active ? "active" : "inactive"}`}>
                {u.is_active ? "Active" : "Inactive"}
              </span>
              <button
                className="row-delete-btn"
                title="Delete user"
                onClick={() => setConfirmDialog({ type: "user", id: u.id, label: u.email })}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        }
      </div>
    </div>
  );

  // ---- ACTIVITY ----
  const renderActivity = () => (
    <div className="admin-section">
      <div className="admin-section-header">
        <h3><Activity size={16} /> Activity Log</h3>
        <button className="admin-btn secondary" onClick={() => { setAuditLoaded(false); loadAuditLogs(); }}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>
      {auditLogs.length === 0
        ? <div style={{ padding: "32px", textAlign: "center", color: "#94a3b8" }}><Activity size={32} style={{ marginBottom: 8, opacity: 0.3 }} /><p>No activity logs yet</p></div>
        : <div className="activity-log">
            {auditLogs.map(log => (
              <div key={log.id} className="activity-log-item">
                <div className="activity-log-dot"><Activity size={14} /></div>
                <div className="activity-log-text">
                  <strong>{log.action.replace(/_/g, " ")}</strong>
                  <span>{log.resource_type && `${log.resource_type} `}{log.resource_id && `· ${log.resource_id}`}</span>
                </div>
                <span className="activity-log-time">{formatDate(log.created_at)}</span>
              </div>
            ))}
          </div>
      }
    </div>
  );

  const isQueueTab = ["all", "open", "inprogress", "waiting", "resolved", "closed"].includes(tab);

  // ---- CONFIRM DIALOG ----
  const renderConfirmDialog = () => {
    if (!confirmDialog) return null;
    const isTicket = confirmDialog.type === "ticket";
    return (
      <div className="confirm-overlay">
        <div className="confirm-dialog">
          <div className="confirm-icon">{isTicket ? "🗑️" : "👤"}</div>
          <h3>Delete {isTicket ? "Ticket" : "User"}?</h3>
          <p>
            {isTicket
              ? <>Are you sure you want to permanently delete ticket <strong>{confirmDialog.label}</strong>? This cannot be undone.</>
              : <>Are you sure you want to permanently delete user <strong>{confirmDialog.label}</strong>? Their tickets will remain but ownership will be removed.</>
            }
          </p>
          <div className="confirm-actions">
            <button className="admin-btn secondary" onClick={() => setConfirmDialog(null)}>
              Cancel
            </button>
            <button
              className="admin-btn danger"
              onClick={() =>
                isTicket
                  ? handleDeleteTicket(confirmDialog.id)
                  : handleDeleteUser(confirmDialog.id)
              }
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="admin-shell">
      {renderConfirmDialog()}
      <aside className="admin-sidebar">
        <div className="admin-sidebar-header">
          <div className="admin-sidebar-logo">
            <div className="admin-sidebar-logo-icon">🛡️</div>
            <div>
              <strong>IT Support Admin</strong>
              <span>Management Dashboard</span>
            </div>
          </div>
          <div className="admin-sidebar-user">
            <div className="admin-sidebar-user-avatar">⚙️</div>
            <div className="admin-sidebar-user-info">
              <strong>{user?.full_name || user?.email?.split("@")[0]}</strong>
              <span>Administrator</span>
            </div>
          </div>
        </div>

        <nav className="admin-nav">
          {/* Dashboard */}
          <div className="admin-nav-section-label">Main Menu</div>
          <button className={`admin-nav-btn ${tab === "dashboard" ? "active" : ""}`} onClick={() => goToTab("dashboard")}>
            <BarChart2 size={17} /> Dashboard
          </button>

          {/* Ticket sections */}
          <div className="admin-nav-section-label" style={{ marginTop: 10 }}>Tickets</div>

          <button className={`admin-nav-btn ${tab === "all" ? "active" : ""}`} onClick={() => goToTab("all")}>
            <Ticket size={17} /> All Tickets
            <span className="admin-nav-badge green">{tickets.length}</span>
          </button>

          <button className={`admin-nav-btn ${tab === "open" ? "active" : ""}`} onClick={() => goToTab("open")}>
            <Inbox size={17} /> Open
            {countByStatus("Open") > 0 && <span className="admin-nav-badge">{countByStatus("Open")}</span>}
          </button>

          <button className={`admin-nav-btn ${tab === "inprogress" ? "active" : ""}`} onClick={() => goToTab("inprogress")}>
            <Activity size={17} /> In Progress
            {countByStatus("In Progress") > 0 && <span className="admin-nav-badge orange">{countByStatus("In Progress")}</span>}
          </button>

          <button className={`admin-nav-btn ${tab === "waiting" ? "active" : ""}`} onClick={() => goToTab("waiting")}>
            <Clock size={17} /> Waiting
            {countByStatus("Waiting") > 0 && <span className="admin-nav-badge orange">{countByStatus("Waiting")}</span>}
          </button>

          <button className={`admin-nav-btn ${tab === "resolved" ? "active" : ""}`} onClick={() => goToTab("resolved")}>
            <CheckCircle2 size={17} /> Resolved
            {countByStatus("Resolved") > 0 && <span className="admin-nav-badge green">{countByStatus("Resolved")}</span>}
          </button>

          <button className={`admin-nav-btn ${tab === "closed" ? "active" : ""}`} onClick={() => goToTab("closed")}>
            <XCircle size={17} /> Closed
            {countByStatus("Closed") > 0 && <span className="admin-nav-badge" style={{ background: "#64748b" }}>{countByStatus("Closed")}</span>}
          </button>

          {/* Management */}
          <div className="admin-nav-section-label" style={{ marginTop: 10 }}>Management</div>

          <button className={`admin-nav-btn ${tab === "users" ? "active" : ""}`} onClick={() => goToTab("users")}>
            <Users size={17} /> Users
            <span className="admin-nav-badge green">{users.length}</span>
          </button>

          <button className={`admin-nav-btn ${tab === "activity" ? "active" : ""}`} onClick={() => goToTab("activity")}>
            <Activity size={17} /> Activity Log
          </button>
        </nav>

        <div className="admin-sidebar-footer">
          {onSwitchToChat && (
            <button className="admin-sidebar-footer-btn" onClick={onSwitchToChat}>
              <MessageSquare size={16} /> Chat Interface
            </button>
          )}
          <button className="admin-sidebar-footer-btn danger" onClick={logout}>
            <LogOut size={16} /> Logout
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <div className="admin-topbar">
          <div className="admin-topbar-title">
            <small>Admin Dashboard</small>
            <h2>
              {tab === "dashboard" && "Overview"}
              {tab === "all" && (selectedTicket ? `Ticket: ${selectedTicket.id}` : "All Tickets")}
              {tab === "open" && (selectedTicket ? `Ticket: ${selectedTicket.id}` : "Open Tickets")}
              {tab === "inprogress" && (selectedTicket ? `Ticket: ${selectedTicket.id}` : "In Progress")}
              {tab === "waiting" && (selectedTicket ? `Ticket: ${selectedTicket.id}` : "Waiting")}
              {tab === "resolved" && (selectedTicket ? `Ticket: ${selectedTicket.id}` : "Resolved")}
              {tab === "closed" && (selectedTicket ? `Ticket: ${selectedTicket.id}` : "Closed Tickets")}
              {tab === "users" && "User Management"}
              {tab === "activity" && "Activity Log"}
            </h2>
          </div>
          <div className="admin-topbar-actions">
            <button className="admin-refresh-btn" onClick={loadDashboard}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>

        <div className="admin-content">
          {error && <div className="admin-alert error"><AlertTriangle size={16} />{error}</div>}

          {loading && tab === "dashboard" ? (
            <div style={{ textAlign: "center", padding: "60px", color: "#94a3b8" }}>
              <RefreshCw size={32} style={{ animation: "spin 1s linear infinite", marginBottom: 12 }} />
              <p>Loading dashboard…</p>
            </div>
          ) : (
            <>
              {tab === "dashboard" && renderDashboard()}
              {isQueueTab && renderQueue()}
              {tab === "users" && renderUsers()}
              {tab === "activity" && renderActivity()}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
