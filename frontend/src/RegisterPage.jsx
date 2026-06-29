import React, { useState } from "react";
import { useAuth } from "./AuthContext";
import "./auth.css";

function getStrength(pw) {
  if (!pw) return { score: 0, label: "", color: "#e2e8f0" };
  let s = 0;
  if (pw.length >= 8)  s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw)) s++;
  if (/[0-9]/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  if (s <= 1) return { score: s, label: "Weak",   color: "#ef4444" };
  if (s <= 2) return { score: s, label: "Fair",   color: "#f59e0b" };
  if (s <= 3) return { score: s, label: "Good",   color: "#3b82f6" };
  return       { score: s, label: "Strong", color: "#22c55e" };
}

export default function RegisterPage({ onSuccess }) {
  const { register, loading, error: authError, setError } = useAuth();
  const [fullName, setFullName]   = useState("");
  const [email, setEmail]         = useState("");
  const [password, setPassword]   = useState("");
  const [confirm, setConfirm]     = useState("");
  const [showPw, setShowPw]       = useState(false);
  const [localError, setLocalError] = useState("");
  const [success, setSuccess]     = useState(false);

  const strength = getStrength(password);
  const pwMatch  = confirm && confirm === password;
  const pwNoMatch = confirm && confirm !== password;

  const clearErrors = () => { setLocalError(""); if (setError) setError(""); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    clearErrors();
    if (!email.trim() || !password.trim()) { setLocalError("Email and password are required"); return; }
    if (password.length < 8) { setLocalError("Password must be at least 8 characters"); return; }
    if (password !== confirm) { setLocalError("Passwords do not match"); return; }
    try {
      await register(email, password, fullName);
      setSuccess(true);
      setTimeout(() => onSuccess?.({ type: "login" }), 2000);
    } catch (err) {
      setLocalError(err.message || "Registration failed");
    }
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
            Join Our<br />
            <em>Support Platform</em>
          </h1>
          <p className="auth-brand-sub">
            Create a free account and get instant access to AI-powered IT support, ticket tracking, and expert admin help.
          </p>
        </div>

        <div className="auth-brand-features">
          {[
            { icon: "🚀", title: "Quick Setup",         desc: "Get started in under a minute" },
            { icon: "🤖", title: "AI-First Support",    desc: "Instant answers from smart AI" },
            { icon: "📬", title: "Ticket Escalation",   desc: "Complex issues go to real admins" },
            { icon: "🔔", title: "Stay Informed",        desc: "Track every ticket in real-time" },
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
              <span className="role-emoji">📝</span>
              <strong>Register</strong>
              <small>As User only</small>
            </div>
            <div className="auth-brand-role-card">
              <span className="role-emoji">⚙️</span>
              <strong>Admin?</strong>
              <small>Use login page</small>
            </div>
          </div>
          <div className="auth-brand-badges">
            <span className="auth-brand-badge">✓ Free Account</span>
            <span className="auth-brand-badge">🔒 Encrypted</span>
            <span className="auth-brand-badge">⚡ Instant</span>
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL ── */}
      <div className="auth-form-panel">
        <div className="auth-form-card">

          {success ? (
            <div className="auth-success-box">
              <div className="auth-success-icon">🎉</div>
              <h3>Account Created!</h3>
              <p>Welcome aboard! Redirecting to login…</p>
            </div>
          ) : (
            <>
              <div className="auth-card-header">
                <div className="auth-card-icon-wrap">📝</div>
                <h2>Create Account</h2>
                <p>Register as a User — admins are assigned by existing admins</p>
              </div>

              {/* Error */}
              {displayError && (
                <div className="auth-error-box">⚠️ {displayError}</div>
              )}

              <form className="auth-form" onSubmit={handleSubmit}>
                {/* Full Name */}
                <div className="auth-field">
                  <label>Full Name <span className="optional">(optional)</span></label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">👤</span>
                    <input type="text" value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      placeholder="Your full name"
                      disabled={loading} autoComplete="name" />
                  </div>
                </div>

                {/* Email */}
                <div className="auth-field">
                  <label>Email Address</label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">✉️</span>
                    <input type="email" value={email}
                      onChange={e => { setEmail(e.target.value); clearErrors(); }}
                      placeholder="your@email.com"
                      className={email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "valid" : ""}
                      disabled={loading} autoComplete="email" required />
                  </div>
                </div>

                {/* Password */}
                <div className="auth-field">
                  <label>Password</label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">🔐</span>
                    <input type={showPw ? "text" : "password"} value={password}
                      onChange={e => { setPassword(e.target.value); clearErrors(); }}
                      placeholder="Min. 8 characters"
                      disabled={loading} autoComplete="new-password" required />
                    <button type="button" className="auth-toggle-pw" onClick={() => setShowPw(!showPw)} tabIndex={-1}>
                      {showPw ? "🙈" : "👁️"}
                    </button>
                  </div>

                  {/* Strength bar */}
                  {password && (
                    <div className="pw-strength">
                      <div className="pw-strength-bar">
                        {[1,2,3,4,5].map(i => (
                          <div key={i} className="pw-strength-segment"
                            style={{ background: i <= strength.score ? strength.color : "#e2e8f0" }} />
                        ))}
                      </div>
                      <span style={{ color: strength.color }}>{strength.label}</span>
                    </div>
                  )}

                  {/* Requirements */}
                  <ul className="pw-requirements">
                    <li className={password.length >= 8 ? "met" : ""}>✓ 8+ characters</li>
                    <li className={/[A-Z]/.test(password) ? "met" : ""}>✓ Uppercase</li>
                    <li className={/[0-9]/.test(password) ? "met" : ""}>✓ Number</li>
                    <li className={/[^A-Za-z0-9]/.test(password) ? "met" : ""}>✓ Symbol</li>
                  </ul>
                </div>

                {/* Confirm password */}
                <div className="auth-field">
                  <label>Confirm Password</label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">🔐</span>
                    <input type={showPw ? "text" : "password"} value={confirm}
                      onChange={e => { setConfirm(e.target.value); clearErrors(); }}
                      placeholder="Repeat password"
                      className={pwMatch ? "valid" : ""}
                      disabled={loading} autoComplete="new-password" required />
                    {confirm && (
                      <span className="auth-match-icon">{pwMatch ? "✅" : "❌"}</span>
                    )}
                  </div>
                </div>

                <button type="submit" className="auth-submit-btn"
                  disabled={loading || !email.trim() || !password.trim() || !confirm.trim()}>
                  {loading ? "⏳ Creating account…" : "Create My Account →"}
                </button>
              </form>

              <div className="auth-divider">
                <span>Already have an account?</span>
              </div>

              <div className="auth-switch-link">
                <button type="button" className="auth-link-btn"
                  onClick={() => onSuccess?.({ type: "login" })}>
                  ← Sign in instead
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
