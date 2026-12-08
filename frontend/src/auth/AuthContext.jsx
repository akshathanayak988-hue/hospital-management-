import { createContext, useContext, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { api } from "../api/client";

export const HOME = { patient: "/patient/dashboard", doctor: "/doctor/dashboard", admin: "/admin/dashboard" };

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore the session on page load.
  useEffect(() => {
    api("/auth/me").then((d) => setUser(d.user)).catch(() => setUser(null)).finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const d = await api("/auth/login", { method: "POST", body: { email, password } });
    setUser(d.user);
    return d.user;
  };
  const register = async (values) => {
    const d = await api("/auth/register", { method: "POST", body: values });
    setUser(d.user);
    return d.user;
  };
  const loginWithGoogle = async (credential) => {
    const d = await api("/auth/google", { method: "POST", body: { credential } });
    setUser(d.user);
    return d.user;
  };
  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } finally { setUser(null); }
  };

  return <AuthContext.Provider value={{ user, loading, login, register, loginWithGoogle, logout }}>{children}</AuthContext.Provider>;
}

/**
 * <ProtectedRoute roles={["admin"]}> ... </ProtectedRoute>
 * This only improves the experience. The backend is what actually enforces access.
 */
export function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <p style={{ padding: 24, fontFamily: "system-ui" }}>Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={HOME[user.role]} replace />;
  return children;
}
