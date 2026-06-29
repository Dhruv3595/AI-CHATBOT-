import React, { createContext, useContext, useState, useCallback, useEffect } from "react";

const AuthContext = createContext(null);

const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(() => localStorage.getItem("access_token"));
  const [refreshToken, setRefreshToken] = useState(() => localStorage.getItem("refresh_token"));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Auto-restore session
  useEffect(() => {
    if (accessToken) {
      getCurrentUser().catch(() => {
        // Session expired or invalid
        logout();
      });
    }
  }, []);

  const setTokens = useCallback((access, refresh) => {
    setAccessToken(access);
    setRefreshToken(refresh);
    if (access) {
      localStorage.setItem("access_token", access);
    } else {
      localStorage.removeItem("access_token");
    }
    if (refresh) {
      localStorage.setItem("refresh_token", refresh);
    } else {
      localStorage.removeItem("refresh_token");
    }
  }, []);

  const api = useCallback(
    async (path, options = {}) => {
      const headers = {
        "Content-Type": "application/json",
        ...options.headers,
      };

      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
      });

      if (response.status === 401 && refreshToken && !options.skipRefresh) {
        // Try to refresh token
        try {
          const refreshRes = await fetch(`${API_BASE}/api/auth/refresh`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refresh_token: refreshToken }),
          });

          if (refreshRes.ok) {
            const data = await refreshRes.json();
            setTokens(data.access_token, refreshToken);

            // Retry original request with new token
            return api(path, { ...options, skipRefresh: true });
          }
        } catch {
          logout();
          return null;
        }
      }

      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail.detail || `Request failed with status ${response.status}`);
      }

      return response.json();
    },
    [accessToken, refreshToken, setTokens]
  );

  const register = useCallback(
    async (email, password, fullName) => {
      setError("");
      setLoading(true);

      try {
        const data = await api("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ email, password, full_name: fullName }),
        });

        return data;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [api]
  );

  const login = useCallback(
    async (email, password, role = "USER") => {
      setError("");
      setLoading(true);

      try {
        const data = await api("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password, role }),
        });

        setTokens(data.access_token, data.refresh_token);
        setUser(data.user);

        return data.user;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [api, setTokens]
  );

  const logout = useCallback(async () => {
    if (accessToken) {
      try {
        await api("/api/auth/logout");
      } catch {
        // Ignore errors during logout
      }
    }

    setUser(null);
    setTokens(null, null);
  }, [api, accessToken, setTokens]);

  const getCurrentUser = useCallback(async () => {
    try {
      const data = await api("/api/auth/me");
      setUser(data);
      return data;
    } catch (err) {
      setUser(null);
      throw err;
    }
  }, [api]);

  const changePassword = useCallback(
    async (currentPassword, newPassword) => {
      setError("");

      try {
        await api("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
        });

        return true;
      } catch (err) {
        setError(err.message);
        throw err;
      }
    },
    [api]
  );

  const updateProfile = useCallback(
    async (updates) => {
      setError("");

      try {
        const data = await api("/api/auth/me", {
          method: "PATCH",
          body: JSON.stringify(updates),
        });

        setUser(data);
        return data;
      } catch (err) {
        setError(err.message);
        throw err;
      }
    },
    [api]
  );

  const isAdmin = user?.role === "ADMIN";
  const isAuthenticated = !!user;

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        refreshToken,
        isAuthenticated,
        isAdmin,
        loading,
        error,
        setError,
        api,
        register,
        login,
        logout,
        getCurrentUser,
        changePassword,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
