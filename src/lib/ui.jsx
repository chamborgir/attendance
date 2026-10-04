import { useEffect, useRef } from "react";
import {
    CircleAlert,
    CircleCheck,
    Info,
    LoaderCircle,
    Search,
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

// Confirmation modal built on the native <dialog>: focus trap, Esc to close, backdrop click to cancel.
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
    const ref = useRef(null);

    useEffect(() => {
        const d = ref.current;
        if (!d) return;
        if (open && !d.open) d.showModal();
        if (!open && d.open) d.close();
    }, [open]);

    return (
        <dialog
            ref={ref}
            className="dialog"
            aria-labelledby="dialog-title"
            onCancel={(e) => {
                e.preventDefault();
                if (!busy) onCancel();
            }}
            onClick={(e) => {
                if (e.target === ref.current && !busy) onCancel();
            }}
        >
            {open && (
                <div className="dialog-body">
                    <h2 id="dialog-title">{title}</h2>
                    <p className="muted">{children}</p>
                    <div className="dialog-actions">
                        <button
                            type="button"
                            onClick={onCancel}
                            disabled={busy}
                        >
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
                    </div>
                </div>
            )}
        </dialog>
    );
}
