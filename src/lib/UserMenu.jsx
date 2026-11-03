import { useEffect, useRef, useState } from "react";
import { ChevronUp, LogOut, UserPen } from "lucide-react";
import { ThemeToggle } from "./theme.jsx";
import EditProfile from "../pages/EditProfile.jsx";

const ROLE = { admin: "Admin", staff: "Volunteer", participant: "Participant" };

// Sidebar footer: avatar + name. Opens upward with theme switch, Edit profile and Sign out.
export default function UserMenu({ email, name, role, onSignOut }) {
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState(false);
    const ref = useRef(null);
    const shown = name || email || "Account";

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

    return (
        <div className="usermenu" ref={ref}>
            {open && (
                <div className="usermenu-pop" role="menu">
                    <div className="usermenu-who">
                        <strong>{shown}</strong>
                        <span className="muted">{email}</span>
                    </div>
                    <ThemeToggle variant="nav" />
                    {role === "participant" && (
                        <button
                            type="button"
                            className="nav-out"
                            role="menuitem"
                            onClick={() => {
                                setOpen(false);
                                setEditing(true);
                            }}
                        >
                            <UserPen size={18} aria-hidden="true" />
                            Edit profile
                        </button>
                    )}
                    <button
                        type="button"
                        className="nav-out"
                        role="menuitem"
                        onClick={onSignOut}
                    >
                        <LogOut size={18} aria-hidden="true" />
                        Sign out
                    </button>
                </div>
            )}

            <button
                type="button"
                className="usermenu-btn"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
            >
                <span className="avatar" aria-hidden="true">
                    {shown.trim().charAt(0).toUpperCase()}
                </span>
                <span className="usermenu-text">
                    <span className="usermenu-label">{shown}</span>
                    <span className="usermenu-role">{ROLE[role] || role}</span>
                </span>
                <ChevronUp
                    size={16}
                    aria-hidden="true"
                    className={open ? "flip" : ""}
                />
            </button>

            {role === "participant" && (
                <EditProfile open={editing} onClose={() => setEditing(false)} />
            )}
        </div>
    );
}
