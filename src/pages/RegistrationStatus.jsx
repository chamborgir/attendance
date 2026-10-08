import { useCallback, useEffect, useState } from "react";
import {
    CircleCheck,
    Clock,
    LoaderCircle,
    LogIn,
    RefreshCw,
    XCircle,
    MailWarning,
} from "lucide-react";
import { Notice } from "../lib/ui.jsx";
import {
    clearSavedRegistration,
    getRegistrationStatus,
    savedRegistration,
} from "../lib/register.js";

const VIEW = {
    pending: {
        Icon: Clock,
        title: "Waiting for approval",
        text: "We received your registration. The organizers are checking your proof of payment. You will get an email once it is approved.",
    },
    approved: {
        Icon: CircleCheck,
        title: "Approved",
        text: "Your registration is approved. Open the email we sent you and tap the activation link. CHECK YOUR SPAM OR JUNK FOLDER if you cannot find it. Then sign in with the password you chose.",
    },
    active: {
        Icon: CircleCheck,
        title: "Account active",
        text: "Your account is active. Sign in with the email and password you chose to see your QR code.",
    },
    rejected: {
        Icon: XCircle,
        title: "Not approved",
        text: "The organizers could not approve this registration. Please register again with a clear picture of your proof of payment.",
    },
    none: {
        Icon: XCircle,
        title: "Registration not found",
        text: "We could not find that registration. Please register again.",
    },
};

export default function RegistrationStatus({ onSignIn, onRegisterAgain }) {
    const [status, setStatus] = useState("pending");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const saved = savedRegistration();

    const check = useCallback(async () => {
        if (!saved?.id) {
            setStatus("none");
            setLoading(false);
            return;
        }
        setLoading(true);
        setError("");
        try {
            setStatus(await getRegistrationStatus(saved.id));
        } catch {
            setError(
                "Could not check right now. Please try again in a moment.",
            );
        } finally {
            setLoading(false);
        }
    }, [saved?.id]);

    // check once on open, and again when the person returns to this tab (no constant polling)
    useEffect(() => {
        check();
        const onVisible = () => {
            if (document.visibilityState === "visible") check();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () =>
            document.removeEventListener("visibilitychange", onVisible);
    }, [check]);

    const { Icon, title, text } = VIEW[status] || VIEW.pending;
    const again = () => {
        clearSavedRegistration();
        onRegisterAgain();
    };

    return (
        <>
            <h1>Registration status</h1>
            <div className="card status-card">
                <span
                    className={
                        "status-ic " +
                        (status === "active" ? "approved" : status)
                    }
                >
                    <Icon size={26} aria-hidden="true" />
                </span>
                <h2>{title}</h2>
                <p className="muted">{text}</p>
                {saved?.email && (
                    <p className="small-text muted">Sent for {saved.email}</p>
                )}
                {(status === "pending" || status === "approved") && (
                    <p className="spam-note">
                        <MailWarning size={20} aria-hidden="true" />
                        <span>
                            <strong>Check your spam or junk folder.</strong> Our
                            email can land there. Mark it "Not spam" so the link
                            works.
                        </span>
                    </p>
                )}
                {error && <Notice kind="error">{error}</Notice>}

                {status === "active" ? (
                    <button className="primary" onClick={onSignIn}>
                        <LogIn size={18} aria-hidden="true" />
                        Sign in
                    </button>
                ) : status === "approved" ? (
                    <button onClick={onSignIn}>
                        <LogIn size={18} aria-hidden="true" />I already
                        activated, sign in
                    </button>
                ) : status === "pending" ? (
                    <button onClick={check} disabled={loading}>
                        {loading ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <RefreshCw size={18} aria-hidden="true" />
                        )}
                        Check again
                    </button>
                ) : (
                    <button className="primary" onClick={again}>
                        Register again
                    </button>
                )}
            </div>
            <p className="muted center">
                <button className="link" onClick={onSignIn}>
                    Sign in
                </button>
                {status === "pending" && (
                    <>
                        {" "}
                        ·{" "}
                        <button className="link" onClick={again}>
                            Use a different email
                        </button>
                    </>
                )}
            </p>
        </>
    );
}
