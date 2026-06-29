import React, { useState } from "react";
import { useAuth } from "./AuthContext";
import "./auth.css";

export default function LoginPage({ onSuccess }) {
  const { login, loading, error: authError, setError } = useAuth();
  const [email, setEmail]           = useState("");
  const [password, setPassword]     = useState("");
  const [role, setRole]             = useState("USER");
  const [showPw, setShowPw]         = useState(false);
  const [localError, setLocalError] = useState("");
  const [wrongRoleHint, setWrongRoleHint] = useState(null);
  const [isValidEmail, setIsValidEmail]   = useState(false);

  const clearErrors = () => { setLocalError(""); setWrongRoleHint(null); if (setError) setError(""); };

  const handleEmail = (v) => { setEmail(v); setIsValidEmail(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)); clearErrors(); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    clearErrors();
    if (!email.trim() || !password.trim()) { setLocalError("Email and password are required"); return; }
    try {
      await login(email, password, role);
      onSuccess?.({ type: "login-success" });
    } catch (err) {
      const msg = err.message || "Login failed";
      setLocalError(msg);
      if (msg.toLowerCase().includes("admin account"))  setWrongRoleHint("ADMIN");
      if (msg.toLowerCase().includes("user account"))   setWrongRoleHint("USER");
    }
  };

  const switchRole = (r) => { setRole(r); clearErrors(); };

  const fillDemo = (r) => {
    setEmail(r === "ADMIN" ? "admin@company.com" : "user@company.com");
    setPassword(r === "ADMIN" ? "admin123" : "password123");
    setRole(r);
    setIsValidEmail(true);
    clearErrors();
  };

  const displayError = authError || localError;

  return (
    <div className="auth-page">

      {/* ── LEFT PANEL ── */}
      <div className="auth-brand-panel">
        <div className="auth-brand-top">
          <div className="auth-brand-logo">
            <div className="auth-brand-logo-box">🛡️</div>
            <div className="auth-brand-logo-text">
              <strong>IT Support Assist</strong>
              <span>AI-Powered Service Desk</span>
            </div>
          </div>

          <h1 className="auth-brand-heading">
            Smart IT Support<br />
            <em>Powered by AI</em>
          </h1>
          <p className="auth-brand-sub">
            Resolve issues faster with AI-driven support, real-time ticket tracking, and dedicated admin oversight.
          </p>
        </div>

        <div className="auth-brand-features">
          {[
            { icon: "🔒", title: "Role-Based Security",   desc: "Strict USER / ADMIN access control" },
            { icon: "⚡", title: "Instant AI Responses",  desc: "Powered by OpenAI, Gemini & Groq" },
            { icon: "🎫", title: "Smart Ticket System",   desc: "Auto-escalation to human admins" },
            { icon: "📊", title: "Admin Dashboard",       desc: "Full visibility of all user issues" },
          ].map(f => (
            <div className="auth-brand-feat" key={f.title}>
              <div className="auth-brand-feat-icon">{f.icon}</div>
              <div className="auth-brand-feat-text">
                <strong>{f.title}</strong>
                <span>{f.desc}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="auth-brand-bottom">
          <div className="auth-brand-roles">
            <div className="auth-brand-role-card">
              <span className="role-emoji">👤</span>
              <strong>User</strong>
              <small>Chat & raise tickets</small>
            </div>
            <div className="auth-brand-role-card">
              <span className="role-emoji">⚙️</span>
              <strong>Admin</strong>
              <small>Manage & resolve</small>
            </div>
          </div>
          <div className="auth-brand-badges">
            <span className="auth-brand-badge">🔒 SSL Secure</span>
            <span className="auth-brand-badge">✓ JWT Auth</span>
            <span className="auth-brand-badge">⚡ Real-time</span>
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL ── */}
      <div className="auth-form-panel">
        <div className="auth-form-card">

          <div className="auth-card-header">
            <div className="auth-card-icon-wrap">🔑</div>
            <h2>Welcome Back</h2>
            <p>Sign in to your account to continue</p>
          </div>

          {/* Error */}
          {displayError && (
            <div className={`auth-error-box ${wrongRoleHint ? "auth-error-box-hint" : ""}`}>
              <div className="auth-error-msg">⚠️ {displayError}</div>
              {wrongRoleHint && (
                <button type="button" className="auth-switch-role-btn" onClick={() => switchRole(wrongRoleHint)}>
                  {wrongRoleHint === "ADMIN" ? "⚙️ Switch to Admin" : "👤 Switch to User"}
                </button>
              )}
            </div>
          )}

          {/* Role tabs */}
          <div className="auth-role-tabs">
            {[
              { id: "USER",  emoji: "👤", label: "User",  sub: "Support Seeker" },
              { id: "ADMIN", emoji: "⚙️", label: "Admin", sub: "Support Team" },
            ].map(r => (
              <button key={r.id} type="button"
                className={`role-tab ${role === r.id ? "active" : ""}`}
                onClick={() => switchRole(r.id)}>
                <span>{r.emoji}</span>
                <span>{r.label}</span>
                <small>{r.sub}</small>
              </button>
            ))}
          </div>

          {/* Role notice */}
          <div className="auth-role-notice">
            {role === "ADMIN"
              ? "⚙️ Admin login — use your admin credentials"
              : "👤 User login — use your user credentials"}
          </div>

          {/* Form */}
          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="auth-field">
              <label>Email Address</label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon">✉️</span>
                <input type="email" value={email}
                  onChange={e => handleEmail(e.target.value)}
                  placeholder="your@email.com"
                  className={isValidEmail ? "valid" : ""}
                  disabled={loading} autoComplete="email" required />
              </div>
            </div>

            <div className="auth-field">
              <label>Password</label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon">🔐</span>
                <input type={showPw ? "text" : "password"} value={password}
                  onChange={e => { setPassword(e.target.value); clearErrors(); }}
                  placeholder="Enter your password"
                  disabled={loading} autoComplete="current-password" required />
                <button type="button" className="auth-toggle-pw" onClick={() => setShowPw(!showPw)} tabIndex={-1}>
                  {showPw ? "🙈" : "👁️"}
                </button>
              </div>
            </div>

            <div className="auth-remember-row">
              <label className="auth-checkbox-label">
                <input type="checkbox" /> Keep me signed in
              </label>
            </div>

            <button type="submit" className="auth-submit-btn"
              disabled={loading || !email.trim() || !password.trim()}>
              {loading ? "⏳ Signing in…" : (role === "ADMIN" ? "Sign in as Admin ⚙️" : "Sign in as User 👤")}
            </button>
          </form>

          {/* Demo accounts */}
          <div className="auth-demo-section">
            <p className="auth-demo-label">Try Demo Accounts</p>
            <div className="auth-demo-buttons">
              <button type="button" className="auth-demo-btn" onClick={() => fillDemo("USER")} disabled={loading}>
                <span>👤</span>
                <span><strong>User Demo</strong><small>user@company.com</small></span>
              </button>
              <button type="button" className="auth-demo-btn auth-demo-btn-admin" onClick={() => fillDemo("ADMIN")} disabled={loading}>
                <span>⚙️</span>
                <span><strong>Admin Demo</strong><small>admin@company.com</small></span>
              </button>
            </div>
          </div>

          <div className="auth-switch-link">
            Don't have an account?{" "}
            <button type="button" className="auth-link-btn" onClick={() => onSuccess?.({ type: "register" })}>
              Create account →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
