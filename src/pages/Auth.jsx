import { useState } from "react";
import { LoaderCircle, LogIn, QrCode, UserPlus } from "lucide-react";
import { supabase } from "../supabase";
import { Notice } from "../lib/ui.jsx";

export default function Auth() {
    const [mode, setMode] = useState("register");
    const [f, setF] = useState({
        name: "",
        school: "",
        email: "",
        password: "",
    });
    const [msg, setMsg] = useState(null);
    const [busy, setBusy] = useState(false);
    const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
    const register = mode === "register";

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        const creds = { email: f.email.trim(), password: f.password };
        const { data, error } = register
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
        if (error) return setMsg({ kind: "error", text: error.message });
        if (register && !data.session)
            setMsg({
                kind: "ok",
                text: "Account created. Check your email to confirm, then sign in.",
            });
    };

    return (
        <div className="auth">
            <div className="logo">
                <QrCode size={26} aria-hidden="true" />
            </div>
            <h1>{register ? "Register for the event" : "Welcome back"}</h1>
            <p className="muted lead">
                {register
                    ? "Get your participant number and QR code to scan at every session."
                    : "Sign in to see your QR code."}
            </p>

            <form className="card" onSubmit={submit}>
                {register && (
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
                            register ? "new-password" : "current-password"
                        }
                    />
                </label>
                <button className="primary" disabled={busy}>
                    {busy ? (
                        <LoaderCircle
                            size={18}
                            className="spin"
                            aria-hidden="true"
                        />
                    ) : register ? (
                        <UserPlus size={18} aria-hidden="true" />
                    ) : (
                        <LogIn size={18} aria-hidden="true" />
                    )}
                    {busy
                        ? "Please wait"
                        : register
                          ? "Create account"
                          : "Sign in"}
                </button>
                {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
            </form>

            <p className="muted center">
                {register ? "Already registered?" : "Need an account?"}{" "}
                <button
                    className="link"
                    onClick={() => {
                        setMode(register ? "login" : "register");
                        setMsg(null);
                    }}
                >
                    {register ? "Sign in" : "Register"}
                </button>
            </p>
        </div>
    );
}
