import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CircleCheck, LoaderCircle, LogIn, QrCode } from "lucide-react";
import { Notice } from "../lib/ui.jsx";
import { clearSavedRegistration, markHasAccount } from "../lib/register.js";

// Opened from the approval email: /activate?token=...
// The link is only used when the person taps the button, so email scanners cannot use it up.
export default function Activate() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const token = params.get("token") || "";
    const valid = /^[0-9a-f]{64}$/.test(token);

    const [stage, setStage] = useState(valid ? "ready" : "invalid"); // ready | done | invalid
    const [busy, setBusy] = useState(false);
    const [merchOnly, setMerchOnly] = useState(false);
    const [msg, setMsg] = useState(
        valid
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
            if (!res.ok || !json?.ok) {
                setMsg({
                    kind: "error",
                    text:
                        json?.error ||
                        "Could not activate your account. Please try again.",
                });
            } else {
                setMerchOnly(!!json.merchOnly);
                // from now on this browser opens on "Sign in", not "Register"
                markHasAccount();
                clearSavedRegistration();
                setStage("done");
            }
        } catch {
            setMsg({
                kind: "error",
                text: "No connection. Please try again.",
            });
        } finally {
            setBusy(false);
        }
    };

    const goSignIn = () => navigate("/?mode=login", { replace: true });

    return (
        <div className="auth auth-center">
            <div className="logo">
                <QrCode size={26} aria-hidden="true" />
            </div>

            {stage === "done" ? (
                <>
                    <h1>Account active</h1>
                    <p className="muted lead">
                        {merchOnly
                            ? "Your merch-only account is active. It does not have a participant number or QR code."
                            : "Sign in with the email and password you chose when you registered to see your QR code."}
                    </p>
                    <div className="card">
                        <button className="primary" onClick={goSignIn}>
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
                            disabled={busy || !valid}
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
