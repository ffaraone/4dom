import { useTranslation } from "react-i18next";
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { LanguageSelect } from "./components/LanguageSelect";
import { AdminPage } from "./pages/AdminPage";
import { GamePage } from "./pages/GamePage";
import { GamesPage } from "./pages/GamesPage";
import { LoginPage } from "./pages/LoginPage";

function Shell() {
  const { t } = useTranslation();
  const { user, loading, logout } = useAuth();
  if (loading) return <p className="muted page">{t("common.loading")}</p>;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <>
      <nav className="topbar">
        <Link to="/" className="brand">
          4dom
        </Link>
        <Link to="/">{t("nav.games")}</Link>
        {user.role === "admin" && <Link to="/admin">{t("nav.backoffice")}</Link>}
        <span className="spacer" />
        <LanguageSelect />
        <span className="muted small">{user.name}</span>
        <button className="link" onClick={() => void logout()}>
          {t("nav.signOut")}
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
            <Route path="/games/:id/:tab" element={<GamePage />} />
            <Route path="/admin" element={<AdminOnly />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
