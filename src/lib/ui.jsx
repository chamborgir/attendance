import { useEffect, useId, useRef, useState } from "react";
import {
    CircleAlert,
    CircleCheck,
    Info,
    LoaderCircle,
    Search,
    SlidersHorizontal,
} from "lucide-react";

export function SearchInput({ value, onChange, placeholder }) {
    return (
        <div className="search">
            <Search size={18} aria-hidden="true" />
            <input
                type="search"
                value={value}
                placeholder={placeholder}
                aria-label={placeholder}
                onChange={(e) => onChange(e.target.value)}
            />
        </div>
    );
}

// Pill-style toggle group. options: [{ value, label }]
export function Segmented({ label, value, onChange, options }) {
    return (
        <div className="seg" role="group" aria-label={label}>
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    className={o.value === value ? "on" : ""}
                    aria-pressed={o.value === value}
                    onClick={() => onChange(o.value)}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

export function Notice({ kind = "info", children }) {
    const Icon =
        kind === "error" ? CircleAlert : kind === "ok" ? CircleCheck : Info;
    return (
        <div
            className={`notice ${kind}`}
            role={kind === "error" ? "alert" : "status"}
        >
            <Icon size={18} aria-hidden="true" />
            <span>{children}</span>
        </div>
    );
}

/* ---------- modals (native <dialog>: focus trap, Esc to close, backdrop click to close) ---------- */

export function Modal({
    open,
    onClose,
    title,
    children,
    actions,
    sheet = false,
    busy = false,
}) {
    const ref = useRef(null);
    const titleId = useId();

    useEffect(() => {
        const d = ref.current;
        if (!d) return;
        if (open && !d.open) d.showModal();
        if (!open && d.open) d.close();
    }, [open]);

    return (
        <dialog
            ref={ref}
            className={sheet ? "dialog sheet" : "dialog"}
            aria-labelledby={titleId}
            onCancel={(e) => {
                e.preventDefault();
                if (!busy) onClose();
            }}
            onClick={(e) => {
                if (e.target === ref.current && !busy) onClose();
            }}
        >
            {open && (
                <div className="dialog-body">
                    <h2 id={titleId}>{title}</h2>
                    {children}
                    {actions && <div className="dialog-actions">{actions}</div>}
                </div>
            )}
        </dialog>
    );
}

export function ConfirmDialog({
    open,
    title,
    children,
    confirmLabel = "Confirm",
    icon: Icon,
    busy = false,
    onConfirm,
    onCancel,
}) {
    return (
        <Modal
            open={open}
            onClose={onCancel}
            title={title}
            busy={busy}
            actions={
                <>
                    <button type="button" onClick={onCancel} disabled={busy}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="primary"
                        onClick={onConfirm}
                        disabled={busy}
                    >
                        {busy ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            Icon && <Icon size={18} aria-hidden="true" />
                        )}
                        {confirmLabel}
                    </button>
                </>
            }
        >
            <p className="muted">{children}</p>
        </Modal>
    );
}

/* ---------- mobile filter sheet ---------- */

export function useMediaQuery(query) {
    const [matches, setMatches] = useState(
        () => window.matchMedia(query).matches,
    );
    useEffect(() => {
        const mq = window.matchMedia(query);
        const update = () => setMatches(mq.matches);
        update();
        mq.addEventListener("change", update);
        return () => mq.removeEventListener("change", update);
    }, [query]);
    return matches;
}
// One button (on every screen size) that opens all filter and sort options in a modal.
// On phones the modal slides up as a bottom sheet.
export function FilterPanel({ activeCount = 0, onReset, children }) {
    const phone = useMediaQuery("(max-width: 720px)");
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                type="button"
                className="filter-trigger"
                aria-label={
                    activeCount
                        ? `Filters and sorting, ${activeCount} active`
                        : "Filters and sorting"
                }
                onClick={() => setOpen(true)}
            >
                <SlidersHorizontal size={18} aria-hidden="true" />
                Filters and sorting
                {activeCount > 0 && <span className="pip">{activeCount}</span>}
            </button>
            <Modal
                open={open}
                onClose={() => setOpen(false)}
                sheet={phone}
                title="Filters and sorting"
                actions={
                    <>
                        <button type="button" onClick={onReset}>
                            Reset
                        </button>
                        <button
                            type="button"
                            className="primary"
                            onClick={() => setOpen(false)}
                        >
                            Done
                        </button>
                    </>
                }
            >
                <div className="sheet-fields">{children}</div>
            </Modal>
        </>
    );
}
