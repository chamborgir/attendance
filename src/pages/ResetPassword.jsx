import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound, LoaderCircle, QrCode } from "lucide-react";
import { supabase } from "../supabase";
import { Notice } from "../lib/ui.jsx";

// Opened from the reset email: /reset-password?token_hash=...
// The link is only used when the person saves a new password, so email scanners cannot use it up.
export default function ResetPassword() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const tokenHash = params.get("token_hash");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const [bad, setBad] = useState(!tokenHash);

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        const { error: linkError } = await supabase.auth.verifyOtp({
            type: "recovery",
            token_hash: tokenHash,
        });
        if (linkError) {
            setBusy(false);
            return setBad(true);
        }
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
            await supabase.auth.signOut();
            setBusy(false);
            return setMsg({
                kind: "error",
                text: `${error.message} Ask the organizers for a new link if this keeps happening.`,
            });
        }
        await supabase.auth.signOut();
        navigate("/", { replace: true, state: { mode: "login" } });
    };

    return (
        <div className="auth auth-center reset-password">
            <div className="logo">
                <QrCode size={26} aria-hidden="true" />
            </div>
            <h1>Choose a new password</h1>
            {bad ? (
                <div className="card">
                    <Notice kind="error">
                        This link is not valid any more. It may have expired,
                        already been used, or logged in. Request a new one.
                    </Notice>
                    <button
                        onClick={() =>
                            navigate("/", {
                                replace: true,
                                state: { mode: "forgot" },
                            })
                        }
                    >
                        Request a new link
                    </button>
                </div>
            ) : (
                <form className="card" onSubmit={submit}>
                    <label style={{ textAlign: "left", width: "100%" }}>
                        New password
                        <input
                            required
                            type="password"
                            minLength={8}
                            maxLength={72}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            autoComplete="new-password"
                        />
                        <span className="muted small-text">
                            At least 8 characters.
                        </span>
                    </label>
                    <button className="primary" disabled={busy}>
                        {busy ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <KeyRound size={18} aria-hidden="true" />
                        )}
                        Save new password
                    </button>
                    {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
                </form>
            )}
        </div>
    );
}
