import { useEffect, useRef, useState } from "react";
import { ChevronDown, CircleUser, LogOut, UserPen } from "lucide-react";
import { ThemeToggle } from "./theme.jsx";
import EditProfile from "../pages/EditProfile.jsx";

const ROLE = { admin: "Admin", staff: "Volunteer", participant: "Participant" };

// One "user" button that holds the signed-in email, the theme switch and Sign out.
export default function UserMenu({ email, role, onSignOut }) {
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState(false);
    const ref = useRef(null);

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
            <button
                type="button"
                className="usermenu-btn"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
            >
                <CircleUser size={20} aria-hidden="true" />
                <span className="usermenu-label">{email || "Account"}</span>
                <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={open ? "flip" : ""}
                />
            </button>

            {open && (
                <div className="usermenu-pop" role="menu">
                    <div className="usermenu-who">
                        <strong>{email}</strong>
                        <span className="muted">{ROLE[role] || role}</span>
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

            {role === "participant" && (
                <EditProfile open={editing} onClose={() => setEditing(false)} />
            )}
        </div>
    );
}
