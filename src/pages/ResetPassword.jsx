import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, LoaderCircle, QrCode } from "lucide-react";
import { supabase } from "../supabase";
import { Notice } from "../lib/ui.jsx";

// Opened from the reset email Supabase sends after an admin approves the request.
export default function ResetPassword() {
    const navigate = useNavigate();
    const [ready, setReady] = useState(null); // null = checking, true = link accepted, false = bad link
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);

    useEffect(() => {
        let alive = true;
        const { data } = supabase.auth.onAuthStateChange((event, session) => {
            if (
                alive &&
                (event === "PASSWORD_RECOVERY" ||
                    (event === "SIGNED_IN" && session))
            )
                setReady(true);
        });
        // the link is read from the address bar a moment after the page opens
        const t = setTimeout(async () => {
            const { data: s } = await supabase.auth.getSession();
            if (alive) setReady(!!s.session);
        }, 1500);
        return () => {
            alive = false;
            clearTimeout(t);
            data.subscription.unsubscribe();
        };
    }, []);

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
            setBusy(false);
            return setMsg({ kind: "error", text: error.message });
        }
        await supabase.auth.signOut();
        navigate("/", { replace: true, state: { mode: "login" } });
    };

    return (
        <div className="auth">
            <div className="logo">
                <QrCode size={26} aria-hidden="true" />
            </div>
            <h1>Choose a new password</h1>
            {ready === false ? (
                <div className="card">
                    <Notice kind="error">
                        This link is not valid any more. It may have expired or
                        already been used. Ask the organizers for a new one.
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
                    <label>
                        New password
                        <input
                            required
                            type="password"
                            minLength={8}
                            maxLength={72}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            autoComplete="new-password"
                            disabled={!ready}
                        />
                        <span className="muted small-text">
                            At least 8 characters.
                        </span>
                    </label>
                    <button className="primary" disabled={busy || !ready}>
                        {busy || ready === null ? (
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
