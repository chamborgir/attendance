import { useState } from "react";
import { supabase } from "../supabase";

export default function Auth() {
    const [mode, setMode] = useState("register");
    const [f, setF] = useState({
        name: "",
        school: "",
        email: "",
        password: "",
    });
    const [msg, setMsg] = useState("");
    const [busy, setBusy] = useState(false);
    const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg("");
        const creds = { email: f.email.trim(), password: f.password };
        const { data, error } =
            mode === "register"
                ? await supabase.auth.signUp({
                      ...creds,
                      options: {
                          data: {
                              full_name: f.name.trim(),
                              school: f.school.trim(),
                          },
                      },
                  })
                : await supabase.auth.signInWithPassword(creds);
        setBusy(false);
        if (error) return setMsg(error.message);
        if (mode === "register" && !data.session)
            setMsg(
                "Account created. Check your email to confirm, then sign in.",
            );
    };

    return (
        <div className="narrow pad">
            <h1>
                {mode === "register" ? "Register for the event" : "Sign in"}
            </h1>
            <p className="muted">
                {mode === "register"
                    ? "You will get a participant number and a QR code to scan at each session."
                    : "Sign in to see your QR code."}
            </p>
            <form onSubmit={submit}>
                {mode === "register" && (
                    <>
                        <label>
                            Full name
                            <input
                                required
                                value={f.name}
                                onChange={set("name")}
                                autoComplete="name"
                            />
                        </label>
                        <label>
                            School or university
                            <input
                                required
                                value={f.school}
                                onChange={set("school")}
                                autoComplete="organization"
                                placeholder="e.g. University of the Philippines"
                            />
                        </label>
                    </>
                )}
                <label>
                    Email
                    <input
                        required
                        type="email"
                        value={f.email}
                        onChange={set("email")}
                        autoComplete="email"
                    />
                </label>
                <label>
                    Password
                    <input
                        required
                        type="password"
                        minLength={6}
                        value={f.password}
                        onChange={set("password")}
                        autoComplete={
                            mode === "register"
                                ? "new-password"
                                : "current-password"
                        }
                    />
                </label>
                <button className="primary" disabled={busy}>
                    {busy
                        ? "Please wait…"
                        : mode === "register"
                          ? "Create account"
                          : "Sign in"}
                </button>
            </form>
            {msg && <p className="notice">{msg}</p>}
            <p className="muted">
                {mode === "register"
                    ? "Already registered?"
                    : "Need an account?"}{" "}
                <button
                    className="link"
                    onClick={() => {
                        setMode(mode === "register" ? "login" : "register");
                        setMsg("");
                    }}
                >
                    {mode === "register" ? "Sign in" : "Register"}
                </button>
            </p>
        </div>
    );
}
