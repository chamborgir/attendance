import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CircleCheck, LoaderCircle, UserPlus } from "lucide-react";
import { Notice } from "../lib/ui.jsx";

async function post(payload) {
    const res = await fetch("/api/volunteer-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (!json)
        throw new Error("The server could not be reached. Please try again.");
    if (!res.ok || !json.ok) throw new Error(json.error || "Request failed");
    return json;
}

// Public page opened from an admin's invitation link: /volunteer-signup?token=...
export default function VolunteerSignup() {
    const [params] = useSearchParams();
    const token = params.get("token") || "";
    const [state, setState] = useState("checking"); // checking | invalid | form | done
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [form, setForm] = useState({ name: "", email: "", password: "" });
    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

    useEffect(() => {
        let live = true;
        post({ action: "check", token })
            .then(() => live && setState("form"))
            .catch((e) => {
                if (live) {
                    setError(e.message);
                    setState("invalid");
                }
            });
        return () => {
            live = false;
        };
    }, [token]);

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            await post({ action: "signup", token, ...form });
            setState("done");
        } catch (err) {
            setError(err.message);
        }
        setBusy(false);
    };

    return (
        <main className="pad narrow vsignup">
            {state === "checking" && (
                <p className="center muted">
                    <LoaderCircle
                        size={18}
                        className="spin"
                        aria-hidden="true"
                    />{" "}
                    Checking your invitation
                </p>
            )}

            {state === "invalid" && (
                <>
                    <h1 className="center">Invitation not valid</h1>
                    <Notice kind="error">{error}</Notice>
                </>
            )}

            {state === "form" && (
                <>
                    <h1>Volunteer sign up</h1>
                    <p className="muted">
                        You were invited to help scan attendance. An admin will
                        approve your account before you can sign in.
                    </p>
                    <form onSubmit={submit}>
                        <label>
                            Full name
                            <input
                                required
                                value={form.name}
                                onChange={set("name")}
                                autoComplete="name"
                            />
                        </label>
                        <label>
                            Email
                            <input
                                required
                                type="email"
                                value={form.email}
                                onChange={set("email")}
                                autoComplete="email"
                            />
                        </label>
                        <label>
                            Password
                            <input
                                required
                                type="password"
                                minLength={8}
                                maxLength={72}
                                value={form.password}
                                onChange={set("password")}
                                autoComplete="new-password"
                            />
                            <span className="muted">
                                At least 8 characters.
                            </span>
                        </label>
                        {error && <Notice kind="error">{error}</Notice>}
                        <button className="primary" disabled={busy}>
                            {busy ? (
                                <LoaderCircle
                                    size={18}
                                    className="spin"
                                    aria-hidden="true"
                                />
                            ) : (
                                <UserPlus size={18} aria-hidden="true" />
                            )}
                            {busy ? "Sending" : "Request volunteer account"}
                        </button>
                    </form>
                </>
            )}

            {state === "done" && (
                <div className="center">
                    <CircleCheck
                        size={44}
                        className="done-icon"
                        aria-hidden="true"
                    />{" "}
                    <h1>Request sent</h1>
                    <p className="muted">
                        An admin needs to approve your account. Once it is
                        approved you can sign in with the email and password you
                        just chose. You may also get an email, so check your
                        spam folder.
                    </p>
                    <p>
                        <Link to="/">Go to sign in</Link>
                    </p>
                </div>
            )}
        </main>
    );
}
