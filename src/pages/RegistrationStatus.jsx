import { useCallback, useEffect, useState } from "react";
import {
    CircleCheck,
    Clock,
    LoaderCircle,
    LogIn,
    RefreshCw,
    XCircle,
} from "lucide-react";
import { Notice } from "../lib/ui.jsx";
import {
    clearSavedRegistration,
    getRegistrationStatus,
    markHasAccount,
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
        text: "Your registration is approved. Open the email we sent you (check spam too) and tap the activation link to activate your account.",
    },
    // approved and the person already tapped the activation link
    active: {
        Icon: CircleCheck,
        title: "Account active",
        text: "Your account is active. Sign in with the email and password you chose when you registered.",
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

    // an active account: this browser should open on "Sign in" from now on
    useEffect(() => {
        if (status === "active") markHasAccount();
    }, [status]);

    const merchOnly = saved?.registrationOption === "merch_only";
    const { Icon, title, text } = VIEW[status] || VIEW.pending;
    const statusText =
        merchOnly && status === "pending"
            ? "We received your merch-only order. The organizers are checking your payment screenshot. You will get an email once it is approved."
            : merchOnly && status === "approved"
              ? "Your merch-only order is approved. Open the email we sent you and tap the activation link to activate your account."
              : text;
    const again = () => {
        clearSavedRegistration();
        onRegisterAgain();
    };
    const signIn = () => {
        markHasAccount();
        onSignIn();
    };

    return (
        <>
            <h1>Registration status</h1>
            <div className="card status-card">
                <span className={"status-ic " + status}>
                    <Icon size={26} aria-hidden="true" />
                </span>
                <h2>{title}</h2>
                <p className="muted">{statusText}</p>
                {saved?.email && (
                    <p className="small-text muted">Sent for {saved.email}</p>
                )}
                {error && <Notice kind="error">{error}</Notice>}

                {status === "active" ? (
                    <button className="primary" onClick={signIn}>
                        <LogIn size={18} aria-hidden="true" />
                        Sign in
                    </button>
                ) : status === "approved" ? (
                    <button className="primary" onClick={signIn}>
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
                <button className="link" onClick={signIn}>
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
