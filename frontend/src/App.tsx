import { Compass, LayoutGrid, LogOut, ShieldCheck, UserRound, Users } from "lucide-react";
import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { Button as AriaButton } from "react-aria-components";
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { LoadingIndicator } from "@/components/application/loading-indicator/loading-indicator";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { RouteProvider } from "@/providers/router-provider";
import { ThemeProvider } from "@/providers/theme-provider";
import { cx } from "@/utils/cx";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { LanguageSelect, ThemeSelect } from "./components/LanguageSelect";
import { Logo } from "./components/Logo";
import { NotificationsMenu } from "./components/NotificationsMenu";
import { AdminPage } from "./pages/AdminPage";
import { GamePage } from "./pages/GamePage";
import { GamesPage } from "./pages/GamesPage";
import { LoginPage } from "./pages/LoginPage";
import { ExplorePage } from "./pages/ExplorePage";
import { PeoplePage } from "./pages/PeoplePage";
import { ProfilePage } from "./pages/ProfilePage";
import { VideoPage } from "./pages/VideoPage";
import { UserAvatar } from "./components/UserAvatar";

function NavItem({
  to,
  icon: Icon,
  label,
}: {
  to: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <NavLink
      to={to}
      end={to === "/"}
      className={({ isActive }) =>
        cx(
          "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2",
          isActive
            ? "bg-secondary text-primary"
            : "text-secondary hover:bg-primary_hover hover:text-secondary_hover",
        )
      }
    >
      <Icon className="size-5 text-fg-quaternary" />
      <span className="max-sm:hidden">{label}</span>
    </NavLink>
  );
}

function AccountMenu() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <Dropdown.Root>
      <AriaButton
        aria-label={t("nav.account")}
        className="flex cursor-pointer items-center gap-2 rounded-full outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <UserAvatar user={user} />
      </AriaButton>
      <Dropdown.Popover className="w-64">
        <div className="flex items-center gap-3 border-b border-secondary px-4 py-3">
          <UserAvatar user={user} size="md" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-primary">{user.name}</p>
            <p className="truncate text-sm text-tertiary">{user.email}</p>
          </div>
        </div>
        <Dropdown.Menu
          aria-label={t("nav.account")}
          onAction={(key) => (key === "profile" ? navigate(`/people/${user.id}`) : void logout())}
        >
          <Dropdown.Item id="profile" icon={UserRound} label={t("nav.profile")} />
          <Dropdown.Item id="logout" icon={LogOut} label={t("nav.signOut")} />
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown.Root>
  );
}

function Shell() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  if (loading)
    return (
      <div className="grid min-h-screen place-items-center">
        <LoadingIndicator type="line-spinner" size="md" label={t("common.loading")} />
      </div>
    );
  if (!user) return <Navigate to="/login" replace />;
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-secondary bg-primary/90 backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-[1600px] items-center gap-2 px-4 sm:gap-4 sm:px-6">
          <NavLink to="/" className="mr-2 rounded-md outline-focus-ring focus-visible:outline-2">
            <Logo />
          </NavLink>
          <NavItem to="/" icon={LayoutGrid} label={t("nav.games")} />
          <NavItem to="/explore" icon={Compass} label={t("nav.explore")} />
          <NavItem to="/people" icon={Users} label={t("nav.people")} />
          {user.role === "admin" && (
            <NavItem to="/admin" icon={ShieldCheck} label={t("nav.backoffice")} />
          )}
          <span className="flex-1" />
          <LanguageSelect />
          <ThemeSelect />
          <NotificationsMenu />
          <AccountMenu />
        </nav>
      </header>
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
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <RouteProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<Shell />}>
                <Route path="/" element={<GamesPage />} />
                <Route path="/games/:id" element={<GamePage />} />
                <Route path="/games/:id/:tab" element={<GamePage />} />
                <Route path="/explore" element={<ExplorePage />} />
                <Route path="/videos/:id" element={<VideoPage />} />
                <Route path="/people" element={<PeoplePage />} />
                <Route path="/people/:id" element={<ProfilePage />} />
                <Route path="/admin" element={<AdminOnly />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </RouteProvider>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
