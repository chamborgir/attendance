import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
    NavLink,
    useLocation,
} from "react-router-dom";
import {
    BadgeCheck,
    Inbox as InboxIcon,
    LayoutDashboard,
    LogOut,
    Menu,
    QrCode,
    ScanLine,
    X,
} from "lucide-react";

import { supabase } from "./supabase";
import Auth from "./pages/Auth.jsx";
import Ticket from "./pages/Ticket.jsx";
import Scanner from "./pages/Scanner.jsx";
import Admin from "./pages/Admin.jsx";
import Approvals from "./pages/Approvals.jsx";
import Activate from "./pages/Activate.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";
import Inbox from "./pages/Inbox.jsx";
import VolunteerSignup from "./pages/VolunteerSignup.jsx";
import UserMenu from "./lib/UserMenu.jsx";

import { ThemeToggle } from "./lib/theme.jsx";
import { usePendingCount } from "./lib/requests.js";

const HOME = { participant: "/ticket", staff: "/scan", admin: "/admin" };
const AuthCtx = createContext({ loading: true, profile: null });
export const useAuth = () => useContext(AuthCtx);

function AuthProvider({ children }) {
    const [state, setState] = useState({ loading: true, profile: null });

    useEffect(() => {
        const load = async (session) => {
            if (!session) return setState({ loading: false, profile: null });
            const { data } = await supabase
                .from("profiles")
                .select("*")
                .eq("id", session.user.id)
                .single();
            setState({ loading: false, profile: data });
        };
        // setTimeout avoids calling Supabase inside its own auth callback
        const { data } = supabase.auth.onAuthStateChange((_e, session) => {
            setTimeout(() => load(session), 0);
        });
        return () => data.subscription.unsubscribe();
    }, []);

    return <AuthCtx.Provider value={state}>{children}</AuthCtx.Provider>;
}

function Guard({ roles, children }) {
    const { loading, profile } = useAuth();
    if (loading) return <p className="muted center pad">Loading…</p>;
    if (!profile) return <Navigate to="/" replace />;
    if (!roles.includes(profile.role))
        return <Navigate to={HOME[profile.role]} replace />;
    return children;
}

function Header() {
    const { profile } = useAuth();
    const [open, setOpen] = useState(false);
    const { pathname } = useLocation();
    const ref = useRef(null);
    const isAdmin = profile?.role === "admin";
    // password requests and profile change requests both land in the Inbox
    const pendingRequests =
        usePendingCount(isAdmin) + usePendingCount(isAdmin, "change_requests");
    const pendingApprovals = usePendingCount(isAdmin, "registrations");
    const volunteerPending = usePendingCount(isAdmin, "volunteer_requests");
    const pending = pendingRequests + pendingApprovals;

    // close the menu after navigating
    useEffect(() => {
        setOpen(false);
    }, [pathname]);

    // close on outside tap or Escape
    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
            if (ref.current && !ref.current.contains(e.target)) setOpen(false);
        };
        const onKey = (e) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    if (!profile) return null;

    const links = [];
    if (profile.role === "participant")
        links.push({ to: "/ticket", label: "My ticket", Icon: QrCode });
    if (profile.role !== "participant")
        links.push({ to: "/scan", label: "Scan", Icon: ScanLine });
    if (profile.role === "admin") {
        links.push({ to: "/admin", label: "Dashboard", Icon: LayoutDashboard });
        links.push({
            to: "/approvals",
            label: "Approvals",
            Icon: BadgeCheck,
            badge: pendingApprovals,
        });
        links.push({
            to: "/inbox",
            label: "Inbox",
            Icon: InboxIcon,
            badge: pendingRequests,
        });
    }

    return (
        <header className="bar" ref={ref}>
            <div className="bar-in">
                <span className="brand">
                    <QrCode size={28} aria-hidden="true" />
                    Event Attendance
                </span>

                <button
                    className="icon-btn menu-btn"
                    aria-label={open ? "Close menu" : "Open menu"}
                    aria-expanded={open}
                    aria-controls="main-nav"
                    onClick={() => setOpen((o) => !o)}
                >
                    {open ? (
                        <X size={20} aria-hidden="true" />
                    ) : (
                        <Menu size={20} aria-hidden="true" />
                    )}
                    {pending > 0 && !open && (
                        <span className="pip dot-only" aria-hidden="true" />
                    )}
                </button>

                <nav id="main-nav" className={open ? "nav open" : "nav"}>
                    {links.map(({ to, label, Icon, badge }) => (
                        <NavLink key={to} to={to}>
                            <Icon size={18} aria-hidden="true" />
                            {label}
                            {badge > 0 && (
                                <span
                                    className="pip"
                                    aria-label={`${badge} waiting`}
                                >
                                    {badge}
                                </span>
                            )}
                        </NavLink>
                    ))}
                    <UserMenu
                        email={profile.email}
                        role={profile.role}
                        onSignOut={() => supabase.auth.signOut()}
                    />
                </nav>
            </div>
        </header>
    );
}

// sign-in, activation and reset pages have no menu, so the toggle floats in a corner
function GuestTheme() {
    const { profile } = useAuth();
    return profile ? null : <ThemeToggle variant="float" />;
}

function Home() {
    const { loading, profile } = useAuth();
    if (loading) return <p className="muted center pad">Loading…</p>;
    if (profile) return <Navigate to={HOME[profile.role]} replace />;
    return <Auth />;
}

export default function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <Header />
                <GuestTheme />{" "}
                <main>
                    <Routes>
                        <Route path="/" element={<Home />} />
                        <Route
                            path="/ticket"
                            element={
                                <Guard roles={["participant"]}>
                                    <Ticket />
                                </Guard>
                            }
                        />
                        <Route
                            path="/scan"
                            element={
                                <Guard roles={["staff", "admin"]}>
                                    <Scanner />
                                </Guard>
                            }
                        />
                        <Route
                            path="/admin"
                            element={
                                <Guard roles={["admin"]}>
                                    <Admin />
                                </Guard>
                            }
                        />
                        <Route
                            path="/approvals"
                            element={
                                <Guard roles={["admin"]}>
                                    <Approvals />
                                </Guard>
                            }
                        />

                        <Route path="/activate" element={<Activate />} />
                        <Route
                            path="/reset-password"
                            element={<ResetPassword />}
                        />
                        <Route
                            path="/volunteer-signup"
                            element={<VolunteerSignup />}
                        />

                        <Route
                            path="/inbox"
                            element={
                                <Guard roles={["admin"]}>
                                    <Inbox />
                                </Guard>
                            }
                        />
                    </Routes>
                </main>
            </BrowserRouter>
        </AuthProvider>
    );
}
