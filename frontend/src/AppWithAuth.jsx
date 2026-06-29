import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock3,
  Inbox,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  RefreshCcw,
  Send,
  ServerCog,
  Settings2,
  ShieldCheck,
  Sun,
  Ticket,
  Trash2,
  User,
  UserRound,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import LoginPage from "./LoginPage";
import RegisterPage from "./RegisterPage";
import AdminPanel from "./AdminPanel";

const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

const FALLBACK_PROVIDERS = {
  local: { label: "Local Assist", requires_key: false, models: ["it-support-rules"] },
  openai: { label: "OpenAI", requires_key: true, models: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1"] },
  gemini: { label: "Google Gemini", requires_key: true, models: ["gemini-1.5-flash", "gemini-1.5-pro"] },
  groq: { label: "Groq", requires_key: true, models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"] },
};

const SUGGESTIONS = [
  "I cannot connect to VPN after entering MFA.",
  "My account is locked and password reset did not work.",
  "Outlook is not receiving emails with attachments.",
  "Production server is down for multiple users.",
  "A user clicked a suspicious phishing link.",
  "Printer queue is stuck and jobs are not printing.",
];

const STATUSES = ["All", "Open", "In Progress", "Waiting", "Resolved", "Closed"];
const TICKET_STATUSES = ["Open", "In Progress", "Waiting", "Resolved", "Closed"];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];

function useStoredState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : initialValue;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }, [key, value]);

  return [value, setValue];
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function truncate(value, limit = 96) {
  if (!value) return "";
  return value.length > limit ? `${value.slice(0, limit - 3)}...` : value;
}

function statusIcon(status) {
  if (status === "Resolved" || status === "Closed") return <CheckCircle2 size={16} />;
  if (status === "Waiting") return <Clock3 size={16} />;
  if (status === "In Progress") return <Activity size={16} />;
  return <Inbox size={16} />;
}

function ChatApp() {
  const { isAuthenticated, user, isAdmin, logout, api } = useAuth();
  const [view, setView] = useState("auth");
  const [authView, setAuthView] = useState("login");

  const [providers, setProviders] = useState(FALLBACK_PROVIDERS);
  const [provider, setProvider] = useStoredState("it-support-provider", "local");
  const [model, setModel] = useStoredState("it-support-model", "it-support-rules");
  const [theme, setTheme] = useStoredState("it-support-theme", "light");
  const [autoTicket, setAutoTicket] = useStoredState("it-support-auto-ticket", true);

  const [tab, setTab] = useState("chat");
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [tickets, setTickets] = useState([]);
  const [ticketResponses, setTicketResponses] = useState({}); // { ticketId: [responses] }
  const [expandedTicket, setExpandedTicket] = useState(null);
  const [ticketFilter, setTicketFilter] = useState("All");
  const [stats, setStats] = useState({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [lastTicket, setLastTicket] = useState(null);
  const [resolutionDrafts, setResolutionDrafts] = useState({});

  const messageEndRef = useRef(null);

  const selectedProvider = providers[provider] || providers.local || FALLBACK_PROVIDERS.local;
  const providerModels = selectedProvider.models || [];
  const requiresKey = Boolean(selectedProvider.requires_key);

  const openTicketCount = stats.tickets_by_status?.Open || 0;
  const activeTicketCount =
    (stats.tickets_by_status?.Open || 0) +
    (stats.tickets_by_status?.["In Progress"] || 0) +
    (stats.tickets_by_status?.Waiting || 0);

  const latestUserMessage = useMemo(
    () => [...messages].reverse().find((message) => message.role === "user")?.content || draft,
    [messages, draft]
  );

  // Auth success handler
  const handleAuthSuccess = async (data) => {
    if (data?.type === "register") {
      setAuthView("register");
    } else if (data?.type === "login") {
      setAuthView("login");
    } else if (data?.type === "login-success") {
      setMessages([]);
      setConversations([]);
      setConversationId("");
      setTickets([]);
      setTicketResponses({});
      setExpandedTicket(null);
      setStats({});
      setLastTicket(null);
      setDraft("");
      setError("");
      setResolutionDrafts({});
      setTab("chat");
      setView("app");
      loadConversations();
      loadTickets();
      loadStats();
    } else {
      setView("app");
      loadConversations();
      loadTickets();
      loadStats();
    }
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const options = providerModels;
    if (options.length && !options.includes(model)) {
      setModel(options[0]);
    }
  }, [provider, providerModels, model, setModel]);

  useEffect(() => {
    if (!isAuthenticated) {
      setView("auth");
      setMessages([]);
      setConversations([]);
      setConversationId("");
      setTickets([]);
      setTicketResponses({});
      setExpandedTicket(null);
      setStats({});
      setLastTicket(null);
      setDraft("");
      setError("");
      setResolutionDrafts({});
      setTab("chat");
    } else {
      setMessages([]);
      setConversations([]);
      setConversationId("");
      setTickets([]);
      setTicketResponses({});
      setExpandedTicket(null);
      setStats({});
      setLastTicket(null);
      setDraft("");
      setError("");
      setResolutionDrafts({});
      setTab("chat");
      setView("app");
      loadConversations();
      loadTickets();
      loadStats();
    }
  }, [isAuthenticated, user?.id]); // also re-run if user ID changes

  useEffect(() => {
    loadTickets();
  }, [ticketFilter]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    setResolutionDrafts((current) => {
      const next = { ...current };
      tickets.forEach((ticket) => {
        if (next[ticket.id] === undefined) {
          next[ticket.id] = ticket.resolution || "";
        }
      });
      return next;
    });
  }, [tickets]);

  async function loadProviders() {
    try {
      const data = await api("/api/providers");
      setProviders(data.providers || FALLBACK_PROVIDERS);
    } catch {
      setProviders(FALLBACK_PROVIDERS);
    }
  }

  async function loadConversations() {
    try {
      const data = await api("/api/conversations");
      setConversations(data.conversations || []);
    } catch {
      setConversations([]);
    }
  }

  async function loadTickets() {
    try {
      setError("");
      const data = await api(`/api/tickets?status=${encodeURIComponent(ticketFilter)}`);
      setTickets(data.tickets || []);
    } catch (err) {
      setTickets([]);
      // Don't show fetch errors for background refreshes - only show on manual action
    }
  }

  async function loadStats() {
    try {
      const data = await api("/api/stats");
      setStats(data || {});
    } catch {
      setStats({});
    }
  }

  async function loadTicketResponses(ticketId) {
    try {
      const data = await api(`/api/tickets/${ticketId}`);
      setTicketResponses(prev => ({ ...prev, [ticketId]: data.responses || [] }));
      setExpandedTicket(ticketId);
    } catch {
      // silently fail
    }
  }

  async function openConversation(id) {
    try {
      setError("");
      const data = await api(`/api/conversations/${id}`);
      setConversationId(data.id);
      setMessages(data.messages || []);
      setLastTicket(null);
      setTab("chat");
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeConversation(id) {
    try {
      await api(`/api/conversations/${id}`, { method: "DELETE" });
      if (conversationId === id) {
        setConversationId("");
        setMessages([]);
      }
      await loadConversations();
      await loadStats();
    } catch (err) {
      setError(err.message);
    }
  }

  function startNewChat() {
    setConversationId("");
    setMessages([]);
    setDraft("");
    setLastTicket(null);
    setError("");
    setTab("chat");
  }

  async function sendMessage(text = draft) {
    const content = text.trim();
    if (!content || sending) return;

    const optimisticMessage = {
      id: `local-${Date.now()}`,
      role: "user",
      content,
      provider,
      model,
      created_at: new Date().toISOString(),
    };

    setDraft("");
    setSending(true);
    setError("");
    setLastTicket(null);
    setMessages((current) => [...current, optimisticMessage]);

    try {
      const data = await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message: content,
          provider,
          model,
          api_key: null,
          conversation_id: conversationId || null,
          user_email: user?.email || null,
          auto_create_ticket: autoTicket,
        }),
      });

      setConversationId(data.conversation_id);
      setMessages((current) => [
        ...current.filter((message) => message.id !== optimisticMessage.id),
        data.user_message,
        data.assistant_message,
      ]);
      if (data.ticket) {
        setLastTicket(data.ticket);
      }
      await Promise.all([loadConversations(), loadTickets(), loadStats()]);
    } catch (err) {
      setMessages((current) => current.filter((message) => message.id !== optimisticMessage.id));
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  async function createManualTicket() {
    const content = latestUserMessage.trim();
    if (!content) return;
    try {
      const data = await api("/api/tickets", {
        method: "POST",
        body: JSON.stringify({
          subject: truncate(content, 120),
          description: content,
          category: "General IT Support",
          priority: "Medium",
          conversation_id: conversationId || null,
          user_email: user?.email || null,
        }),
      });
      setLastTicket(data.ticket);
      await Promise.all([loadTickets(), loadStats()]);
      setTab("tickets");
    } catch (err) {
      setError(err.message);
    }
  }

  async function patchTicket(id, updates) {
    try {
      const data = await api(`/api/tickets/${id}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      setTickets((current) => current.map((ticket) => (ticket.id === id ? data.ticket : ticket)));
      await loadStats();
    } catch (err) {
      setError(err.message);
    }
  }

  // Auth views
  if (!isAuthenticated) {
    return authView === "login" ? (
      <LoginPage onSuccess={handleAuthSuccess} />
    ) : (
      <RegisterPage onSuccess={handleAuthSuccess} />
    );
  }

  // Admin view
  if (isAdmin && view !== "chat") {
    return <AdminPanel onSwitchToChat={() => setView("chat")} />;
  }

  // Chat view
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <ServerCog size={24} />
          </div>
          <div>
            <strong>IT Support Assist</strong>
            <span>Automated service desk</span>
          </div>
        </div>

        <div className="user-profile">
          <div className="user-avatar">
            <User size={20} />
          </div>
          <div className="user-info">
            <span className="user-name">{user?.full_name || user?.email}</span>
            <span className="user-role">{user?.role || "User"}</span>
          </div>
          {isAdmin && (
            <button
              className="btn-link"
              onClick={() => setView("admin")}
              title="Admin Dashboard"
            >
              ⚙️
            </button>
          )}
          <button className="btn-link" onClick={logout} title="Logout">
            <LogOut size={16} />
          </button>
        </div>

        <button className="primary-action" type="button" onClick={startNewChat}>
          <Plus size={18} />
          New chat
        </button>

        <div className="mode-switch" role="tablist" aria-label="Workspace">
          <button className={tab === "chat" ? "active" : ""} type="button" onClick={() => setTab("chat")}>
            <MessageSquare size={17} />
            Chat
          </button>
          <button className={tab === "tickets" ? "active" : ""} type="button" onClick={() => setTab("tickets")}>
            <Ticket size={17} />
            Tickets
          </button>
        </div>

        <div className="sidebar-section">
          <div className="section-label">Conversations</div>
          <div className="conversation-list">
            {conversations.length === 0 ? (
              <div className="empty-compact">No saved chats yet.</div>
            ) : (
              conversations.map((conversation) => (
                <div
                  className={`conversation-item ${conversation.id === conversationId ? "active" : ""}`}
                  key={conversation.id}
                >
                  <button type="button" onClick={() => openConversation(conversation.id)}>
                    <span>{conversation.title}</span>
                    <small>{truncate(conversation.last_message || "No messages", 74)}</small>
                  </button>
                  <button
                    className="icon-button quiet"
                    type="button"
                    title="Delete conversation"
                    onClick={() => removeConversation(conversation.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">AI-Assisted Chatbot</p>
            <h1>Automated IT support</h1>
          </div>
          <div className="top-actions">
            <div className="health-pill">
              <ShieldCheck size={16} />
              {selectedProvider.label}
            </div>
            <button
              className="icon-button"
              type="button"
              title={theme === "dark" ? "Use light theme" : "Use dark theme"}
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>

        {error ? (
          <div className="alert-line">
            <AlertTriangle size={17} />
            {error}
          </div>
        ) : null}

        {tab === "chat" ? (
          <section className="chat-layout">
            <div className="chat-panel">
              <div className="chat-head">
                <div>
                  <span className="section-label">Support conversation</span>
                  <strong>{conversationId || "New request"}</strong>
                </div>
                <div className="mini-metrics">
                  <span>{messages.length} messages</span>
                  <span>{activeTicketCount} active tickets</span>
                </div>
              </div>

              <div className="message-stage">
                {messages.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">
                      <Bot size={28} />
                    </div>
                    <h2>Start an IT support request</h2>
                    <p>Select a prompt or type a technical issue, outage, access request, or troubleshooting question.</p>
                    <div className="suggestion-grid">
                      {SUGGESTIONS.map((suggestion) => (
                        <button type="button" key={suggestion} onClick={() => sendMessage(suggestion)}>
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((message) => (
                    <article className={`message ${message.role}`} key={message.id}>
                      <div className="message-avatar">
                        {message.role === "assistant" ? <Bot size={18} /> : <UserRound size={18} />}
                      </div>
                      <div className="message-body">
                        <div className="message-meta">
                          <strong>{message.role === "assistant" ? "Support AI" : "You"}</strong>
                          <span>{formatDate(message.created_at)}</span>
                        </div>
                        <p>{message.content}</p>
                      </div>
                    </article>
                  ))
                )}

                {sending ? (
                  <article className="message assistant">
                    <div className="message-avatar">
                      <Bot size={18} />
                    </div>
                    <div className="message-body typing">
                      <span />
                      <span />
                      <span />
                    </div>
                  </article>
                ) : null}
                <div ref={messageEndRef} />
              </div>

              {lastTicket ? (
                <div className="ticket-notice">
                  <Ticket size={18} />
                  <div>
                    <strong>{lastTicket.id}</strong>
                    <span>{lastTicket.subject}</span>
                  </div>
                  <button type="button" onClick={() => setTab("tickets")}>
                    View
                  </button>
                </div>
              ) : null}

              <form
                className="composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  sendMessage();
                }}
              >
                <textarea
                  value={draft}
                  rows={2}
                  placeholder="Describe the IT support issue..."
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      sendMessage();
                    }
                  }}
                />
                <button className="send-button" type="submit" disabled={sending || !draft.trim()} title="Send">
                  <Send size={19} />
                </button>
              </form>
            </div>

            <aside className="control-panel">
              <section className="panel-group">
                <h2>
                  <Settings2 size={18} />
                  AI routing
                </h2>
                <div className="provider-grid">
                  {Object.entries(providers).map(([key, item]) => (
                    <button
                      className={provider === key ? "active" : ""}
                      type="button"
                      key={key}
                      onClick={() => setProvider(key)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <label className="field">
                  <span>Model</span>
                  <select value={model} onChange={(event) => setModel(event.target.value)}>
                    {providerModels.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                {requiresKey ? (
                  <div className="api-key-notice">
                    <ShieldCheck size={16} />
                    <span>API keys are configured securely on the server</span>
                  </div>
                ) : null}

                <label className="toggle-line">
                  <input type="checkbox" checked={autoTicket} onChange={(event) => setAutoTicket(event.target.checked)} />
                  <span>Automatic escalation</span>
                </label>
              </section>

              <section className="panel-group">
                <h2>
                  <Activity size={18} />
                  Queue
                </h2>
                <div className="queue-grid">
                  <div>
                    <span>Open</span>
                    <strong>{openTicketCount}</strong>
                  </div>
                  <div>
                    <span>Messages</span>
                    <strong>{stats.total_messages || 0}</strong>
                  </div>
                </div>
                <button className="secondary-action" type="button" onClick={createManualTicket} disabled={!latestUserMessage.trim()}>
                  <Ticket size={17} />
                  Create ticket
                </button>
              </section>
            </aside>
          </section>
        ) : (
          <section className="tickets-view">
            <div className="ticket-toolbar">
              <div>
                <span className="section-label">Your tickets</span>
                <h2>Support ticket history</h2>
              </div>
              <button className="secondary-action compact" type="button"
                onClick={() => { loadTickets(); loadStats(); setTicketResponses({}); setExpandedTicket(null); }}>
                <RefreshCcw size={16} /> Refresh
              </button>
            </div>

            {/* Status filter tabs */}
            <div className="status-filter">
              {STATUSES.map((status) => (
                <button
                  className={ticketFilter === status ? "active" : ""}
                  type="button" key={status}
                  onClick={() => { setTicketFilter(status); setExpandedTicket(null); }}
                >
                  {status}
                  {status !== "All" && stats.tickets_by_status?.[status] > 0 && (
                    <span className="filter-count">{stats.tickets_by_status[status]}</span>
                  )}
                </button>
              ))}
            </div>

            {/* Stats */}
            <div className="stats-grid">
              <div><span>Total chats</span><strong>{stats.total_conversations || 0}</strong></div>
              <div><span>Open</span><strong>{stats.tickets_by_status?.Open || 0}</strong></div>
              <div><span>In Progress</span><strong>{stats.tickets_by_status?.["In Progress"] || 0}</strong></div>
              <div><span>Resolved</span><strong>{(stats.tickets_by_status?.Resolved || 0) + (stats.tickets_by_status?.Closed || 0)}</strong></div>
            </div>

            <div className="ticket-list">
              {tickets.length === 0 ? (
                <div className="empty-state slim">
                  <Inbox size={26} />
                  <h2>No tickets in this view</h2>
                  <p>Your escalated support issues will appear here.</p>
                </div>
              ) : (
                tickets.map((ticket) => {
                  const isExpanded = expandedTicket === ticket.id;
                  const responses = ticketResponses[ticket.id] || [];
                  const hasAdminResponse = ticket.resolution || responses.length > 0;

                  return (
                    <article className="ticket-card user-ticket" key={ticket.id}>
                      <div className="ticket-main">
                        <div className="ticket-title-row">
                          <span className={`status-chip ${ticket.status.replace(/\s+/g, "-").toLowerCase()}`}>
                            {statusIcon(ticket.status)} {ticket.status}
                          </span>
                          <span className={`priority-chip ${ticket.priority.toLowerCase()}`}>{ticket.priority}</span>
                          {hasAdminResponse && (
                            <span className="admin-replied-badge">💬 Admin replied</span>
                          )}
                        </div>
                        <h3>{ticket.subject}</h3>
                        <p>{ticket.description}</p>
                        <div className="ticket-meta">
                          <span>{ticket.id}</span>
                          <span>{ticket.category}</span>
                          <span>{formatDate(ticket.created_at)}</span>
                        </div>

                        {/* Resolution from ticket object */}
                        {ticket.resolution && (
                          <div className="admin-response-box">
                            <div className="admin-response-label">
                              <ShieldCheck size={14} /> Admin Resolution
                            </div>
                            <p>{ticket.resolution}</p>
                          </div>
                        )}

                        {/* View responses button */}
                        <div className="ticket-actions-row">
                          <button
                            className="view-responses-btn"
                            type="button"
                            onClick={() => {
                              if (isExpanded) {
                                setExpandedTicket(null);
                              } else {
                                loadTicketResponses(ticket.id);
                              }
                            }}
                          >
                            {isExpanded ? "▲ Hide responses" : `▼ View admin responses${responses.length > 0 ? ` (${responses.length})` : ""}`}
                          </button>
                        </div>

                        {/* Expanded admin responses */}
                        {isExpanded && (
                          <div className="admin-responses-thread">
                            {responses.length === 0 ? (
                              <div className="no-responses-yet">
                                No admin responses yet. Your ticket is being reviewed.
                              </div>
                            ) : (
                              responses.map((r) => (
                                <div className="user-response-bubble" key={r.id}>
                                  <div className="user-response-header">
                                    <span className="user-response-admin">⚙️ {r.admin_name || r.admin_email || "Support Team"}</span>
                                    <span className="user-response-time">{formatDate(r.created_at)}</span>
                                  </div>
                                  <p>{r.message}</p>
                                </div>
                              ))
                            )}
                          </div>
                        )}

                        {(ticket.status === "Resolved" || ticket.status === "Closed") && !ticket.resolution && responses.length === 0 && (
                          <div className="ticket-resolved-note">
                            ✅ This ticket has been resolved by the support team.
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default ChatApp;
