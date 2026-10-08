import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CircleCheck, LoaderCircle, LogIn, QrCode } from "lucide-react";
import { Notice } from "../lib/ui.jsx";
import { clearSavedRegistration } from "../lib/register.js";

// Opened from the approval email: /activate?token=...
// The link is only used when the person taps the button, so email scanners cannot use it up.
export default function Activate() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const token = params.get("token");

    const [done, setDone] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(
        token
            ? null
            : {
                  kind: "error",
                  text: "This activation link is not complete. Open the link from your approval email again.",
              },
    );

    const activate = async () => {
        setBusy(true);
        setMsg(null);
        try {
            const res = await fetch("/api/activate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.ok)
                throw new Error(
                    json?.error ||
                        "Could not activate your account. Please try again.",
                );
            clearSavedRegistration();
            setDone(true);
        } catch (e) {
            setMsg({ kind: "error", text: e.message });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="auth auth-center">
            {" "}
            <div className="logo">
                <QrCode size={26} aria-hidden="true" />
            </div>
            {done ? (
                <>
                    <h1>Your account is active</h1>
                    <p className="muted lead">
                        Sign in with the email and password you chose when you
                        registered to see your QR code.
                    </p>
                    <div className="card">
                        <button
                            className="primary"
                            onClick={() =>
                                navigate("/", {
                                    replace: true,
                                    state: { mode: "login" },
                                })
                            }
                        >
                            <LogIn size={18} aria-hidden="true" />
                            Sign in
                        </button>
                    </div>
                </>
            ) : (
                <>
                    <h1>Activate your account</h1>
                    <p className="muted lead">
                        Your registration was approved. Tap the button to
                        activate your account.
                    </p>
                    <div className="card">
                        <button
                            className="primary"
                            onClick={activate}
                            disabled={busy || !token}
                        >
                            {busy ? (
                                <LoaderCircle
                                    size={18}
                                    className="spin"
                                    aria-hidden="true"
                                />
                            ) : (
                                <CircleCheck size={18} aria-hidden="true" />
                            )}
                            Activate my account
                        </button>
                        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
                    </div>
                </>
            )}
        </div>
    );
}
