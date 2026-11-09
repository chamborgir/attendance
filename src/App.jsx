import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
} from "react";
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
    Bell,
    Eye,
    EyeOff,
    FileSpreadsheet,
    Inbox as InboxIcon,
    LayoutDashboard,
    LoaderCircle,
    PanelRightClose,
    PanelRightOpen,
    QrCode,
    ScanLine,
    Shirt,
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
import { AdminExportContext } from "./lib/adminExport.jsx";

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
            const { data, error } = await supabase
                .from("profiles")
                .select("*")
                .eq("id", session.user.id)
                .single();
            if (error) {
                setState({ loading: false, profile: null });
                return;
            }
            const { data: registrationOption, error: registrationError } =
                await supabase.rpc("my_registration_option");
            const merchOnly =
                registrationError
                    ? !data.participant_no
                    : registrationOption === "merch_only" ||
                      (!registrationOption && !data.participant_no);
            setState({
                loading: false,
                profile: {
                    ...data,
                    merch_only: merchOnly,
                },
            });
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

// Credits line shown at the bottom of every page
const AUTHOR = "chamborgir";
const AUTHOR_URL = "https://rb-dev.vercel.app/";
function ReactMark() {
    return (
        <svg
            className="react-mark"
            width="16"
            height="16"
            viewBox="-11.5 -10.2 23 20.4"
            aria-hidden="true"
        >
            <circle r="2.05" fill="currentColor" />
            <g stroke="currentColor" strokeWidth="1" fill="none">
                <ellipse rx="11" ry="4.2" />
                <ellipse rx="11" ry="4.2" transform="rotate(60)" />
                <ellipse rx="11" ry="4.2" transform="rotate(120)" />
            </g>
        </svg>
    );
}
function Credits() {
    // the choice is remembered on this device
    const [hidden, setHidden] = useState(() => {
        try {
            return localStorage.getItem("credits-hidden") === "1";
        } catch {
            return false;
        }
    });
    const toggle = () => {
        setHidden((h) => {
            try {
                localStorage.setItem("credits-hidden", h ? "0" : "1");
            } catch {
                /* ignore */
            }
            return !h;
        });
    };
    return (
        <footer className={hidden ? "credits is-hidden" : "credits"}>
            {!hidden && (
                <span>
                    Made with <ReactMark /> <b>React</b> + others by{" "}
                    <a
                        href={AUTHOR_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {AUTHOR}
                    </a>
                </span>
            )}
            <button
                type="button"
                className="credits-hide"
                onClick={toggle}
                aria-label={hidden ? "Show credits" : "Hide credits"}
                aria-pressed={hidden}
                title={hidden ? "Show credits" : "Hide credits"}
            >
                {hidden ? (
                    <Eye size={12} aria-hidden="true" />
                ) : (
                    <EyeOff size={12} aria-hidden="true" />
                )}
            </button>
        </footer>
    );
}

// Bell: one button that lists everything waiting (approvals and inbox)
function Notifications({ items }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    const { pathname } = useLocation();
    const total = items.reduce((n, i) => n + i.count, 0);

    useEffect(() => setOpen(false), [pathname]);
    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
            if (ref.current && !ref.current.contains(e.target)) setOpen(false);
        };
        const onKey = (e) => e.key === "Escape" && setOpen(false);
        document.addEventListener("pointerdown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    return (
        <div className="notif" ref={ref}>
            <button
                type="button"
                className="top-bell"
                aria-label={`Notifications, ${total} waiting`}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
            >
                <Bell size={19} aria-hidden="true" />
                {total > 0 && <span className="pip">{total}</span>}
            </button>
            {open && (
                <div className="notif-pop" role="menu">
                    <p className="notif-title">Notifications</p>
                    {items.map(({ to, label, count, Icon }) => (
                        <NavLink
                            key={to}
                            to={to}
                            className="notif-row"
                            role="menuitem"
                        >
                            <Icon size={18} aria-hidden="true" />
                            <span>
                                {label}
                                <small>
                                    {count > 0
                                        ? `${count} waiting`
                                        : "All caught up"}
                                </small>
                            </span>
                            {count > 0 && <span className="pip">{count}</span>}
                        </NavLink>
                    ))}
                </div>
            )}
        </div>
    );
}

// Left sidebar + top bar for signed-in users. Guests (sign in, activate, reset) get a bare page.
function Shell({ children }) {
    const { profile } = useAuth();
    const [adminExport, setAdminExport] = useState(null);
    const [open, setOpen] = useState(false); // phone drawer
    const [collapsed, setCollapsed] = useState(() => {
        try {
            return localStorage.getItem("side-collapsed") === "1";
        } catch {
            return false;
        }
    });
    const { pathname } = useLocation();
    const isAdmin = profile?.role === "admin";
    const registerAdminExport = useCallback(
        (action) => setAdminExport(action),
        [],
    );

    // one button for every screen: drawer on phones, hide/show on larger screens
    const toggleSide = () => {
        if (window.matchMedia("(max-width: 900px)").matches) {
            setOpen((o) => !o);
            return;
        }
        setCollapsed((c) => {
            try {
                localStorage.setItem("side-collapsed", c ? "0" : "1");
            } catch {
                /* private mode: just not remembered */
            }
            return !c;
        });
    };
    const hideSide = () => {
        setOpen(false);
        setCollapsed(true);
        try {
            localStorage.setItem("side-collapsed", "1");
        } catch {
            /* ignore */
        }
    };
    // password requests and profile change requests both land in the Inbox
    const pendingRequests =
        usePendingCount(isAdmin) + usePendingCount(isAdmin, "change_requests");
    const pendingApprovals = usePendingCount(isAdmin, "registrations");

    // close the drawer after navigating
    useEffect(() => {
        setOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [open]);

    if (!profile)
        return (
            <div className="guest-shell">
                <main>{children}</main>
                <Credits />
            </div>
        );

    const links = [];
    if (profile.role === "participant")
        links.push(
            profile.merch_only
                ? { to: "/ticket", label: "My merch", Icon: Shirt }
                : { to: "/ticket", label: "My ticket", Icon: QrCode },
        );
    if (profile.role !== "participant")
        links.push({ to: "/scan", label: "Scan", Icon: ScanLine });
    if (isAdmin) {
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

    const pending = pendingRequests + pendingApprovals;
    const who = profile.name || profile.full_name || profile.email || "";
    const first = who.split(/[ @]/)[0];

    return (
        <div className={collapsed ? "shell collapsed" : "shell"}>
            <aside className={open ? "side open" : "side"}>
                <div className="side-in">
                    <div className="side-head">
                        <span className="brand">
                            <span>
                                <span className="gotg gotg-gold">
                                    21st RSCon
                                </span>
                                <small>Regional Conference</small>
                            </span>
                        </span>
                        <button
                            className="icon-btn side-close"
                            aria-label="Hide menu"
                            onClick={hideSide}
                        >
                            <X size={18} aria-hidden="true" />
                        </button>
                    </div>

                    {/* <p className="side-label">Menu</p> */}
                    <nav id="main-nav" className="nav">
                        {links.map(({ to, label, Icon, badge }) => (
                            <NavLink key={to} to={to}>
                                <Icon size={19} aria-hidden="true" />
                                <span className="nav-text">{label}</span>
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
                        {isAdmin && adminExport && (
                            <button
                                type="button"
                                className="nav-out"
                                onClick={adminExport.onExport}
                                disabled={adminExport.exporting}
                            >
                                {adminExport.exporting ? (
                                    <LoaderCircle
                                        size={19}
                                        className="spin"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <FileSpreadsheet
                                        size={19}
                                        aria-hidden="true"
                                    />
                                )}
                                <span className="nav-text">
                                    {adminExport.exporting
                                        ? "Exporting…"
                                        : "Export Excel"}
                                </span>
                            </button>
                        )}
                    </nav>

                    <div className="side-foot">
                        <UserMenu
                            email={profile.email}
                            name={who === profile.email ? "" : who}
                            role={profile.role}
                            onSignOut={() => supabase.auth.signOut()}
                        />
                    </div>
                </div>
            </aside>
            {open && (
                <div
                    className="scrim"
                    onClick={() => setOpen(false)}
                    aria-hidden="true"
                />
            )}

            <div className="shell-main">
                <header className="topbar">
                    <span className="top-brand">
                        <span className="gotg gotg-gold">21st RSCon</span>
                    </span>
                    <span className="top-hello">
                        Welcome back{first ? `, ${first}` : ""}
                    </span>
                    <div className="top-actions">
                        {isAdmin && (
                            <Notifications
                                items={[
                                    {
                                        to: "/approvals",
                                        label: "Approvals",
                                        count: pendingApprovals,
                                        Icon: BadgeCheck,
                                    },
                                    {
                                        to: "/inbox",
                                        label: "Inbox",
                                        count: pendingRequests,
                                        Icon: InboxIcon,
                                    },
                                ]}
                            />
                        )}
                        <button
                            type="button"
                            className="avatar-btn"
                            aria-label={
                                open || !collapsed ? "Hide menu" : "Show menu"
                            }
                            aria-expanded={open || !collapsed}
                            aria-controls="main-nav"
                            title={
                                open || !collapsed ? "Hide menu" : "Show menu"
                            }
                            onClick={toggleSide}
                        >
                            <span className="ab-init" aria-hidden="true">
                                {(first || "?").charAt(0).toUpperCase()}
                            </span>
                            <span className="ab-icon" aria-hidden="true">
                                {collapsed ? (
                                    <PanelRightOpen size={20} />
                                ) : (
                                    <PanelRightClose size={20} />
                                )}
                            </span>
                            {pending > 0 && collapsed && (
                                <span
                                    className="pip dot-only"
                                    aria-hidden="true"
                                />
                            )}
                        </button>
                    </div>
                </header>
                <main>
                    <AdminExportContext.Provider value={registerAdminExport}>
                        {children}
                    </AdminExportContext.Provider>
                </main>
                <Credits />
            </div>
        </div>
    );
}

// sign-in, activation and reset pages have no menu, so the toggle floats in a corner
function GuestTheme() {
    const { loading, profile } = useAuth();
    // nothing while the session is still loading, so it never flashes in
    return loading || profile ? null : (
        <div className="guest-theme">
            <ThemeToggle variant="float" />
        </div>
    );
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
                <GuestTheme />
                <Shell>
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
                </Shell>
            </BrowserRouter>
        </AuthProvider>
    );
}
