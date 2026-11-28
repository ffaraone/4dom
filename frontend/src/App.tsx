import { BrowserRouter, Link, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { AdminPage } from "./pages/AdminPage";
import { GamePage } from "./pages/GamePage";
import { GamesPage } from "./pages/GamesPage";
import { LoginPage } from "./pages/LoginPage";

function Shell() {
  const { user, loading, logout } = useAuth();
  if (loading) return <p className="muted page">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <>
      <nav className="topbar">
        <Link to="/" className="brand">
          4dom
        </Link>
        <Link to="/">Games</Link>
        {user.role === "admin" && <Link to="/admin">Backoffice</Link>}
        <span className="spacer" />
        <span className="muted small">{user.name}</span>
        <button className="link" onClick={() => void logout()}>
          sign out
        </button>
      </nav>
      <Outlet />
    </>
  );
}

function AdminOnly() {
  const { user } = useAuth();
  return user?.role === "admin" ? <AdminPage /> : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<Shell />}>
            <Route path="/" element={<GamesPage />} />
            <Route path="/games/:id" element={<GamePage />} />
            <Route path="/admin" element={<AdminOnly />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
