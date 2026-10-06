import { useState } from "react";
import {
    ArrowLeft,
    LoaderCircle,
    LogIn,
    Mail,
    QrCode,
    UserPlus,
} from "lucide-react";
import { supabase } from "../supabase";
import { Notice } from "../lib/ui.jsx";
import { SCHOOLS } from "../lib/schools.js";

const COPY = {
    register: {
        title: "Register for the event",
        lead: "Get your participant number and QR code to scan at every session.",
    },
    login: { title: "Welcome back", lead: "Sign in to see your QR code." },
    forgot: {
        title: "Forgot your password?",
        lead: "Send a request to the organizers. Once they approve it, a temporary password is emailed to you.",
    },
};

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
    const forgot = mode === "forgot";

    const go = (next) => {
        setMode(next);
        setMsg(null);
    };

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);

        if (forgot) {
            const { error } = await supabase.rpc("request_password_reset", {
                p_email: f.email.trim(),
            });
            setBusy(false);
            if (error)
                return setMsg({
                    kind: "error",
                    text: "Your request could not be sent. Please try again.",
                });
            // same answer whether or not the email is registered, so nobody can probe for accounts
            return setMsg({
                kind: "ok",
                text: "Request sent. If that email is registered, the organizers will review it and email you a temporary password.",
            });
        }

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

    const Icon = busy ? null : forgot ? Mail : register ? UserPlus : LogIn;
    const label = busy
        ? "Please wait"
        : forgot
          ? "Send request"
          : register
            ? "Create account"
            : "Sign in";

    return (
        <div className="auth">
            <div className="logo">
                <QrCode size={26} aria-hidden="true" />
            </div>
            <h1>{COPY[mode].title}</h1>
            <p className="muted lead">{COPY[mode].lead}</p>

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
                            <select
                                required
                                value={f.school}
                                onChange={set("school")}
                            >
                                <option value="" disabled>
                                    Select your school
                                </option>
                                {SCHOOLS.map((s) => (
                                    <option key={s} value={s}>
                                        {s}
                                    </option>
                                ))}
                            </select>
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
                {!forgot && (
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
                )}
                {mode === "login" && (
                    <button
                        type="button"
                        className="link forgot-link"
                        onClick={() => go("forgot")}
                    >
                        Forgot password?
                    </button>
                )}
                <button className="primary" disabled={busy}>
                    {busy ? (
                        <LoaderCircle
                            size={18}
                            className="spin"
                            aria-hidden="true"
                        />
                    ) : (
                        <Icon size={18} aria-hidden="true" />
                    )}
                    {label}
                </button>
                {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
            </form>

            {forgot ? (
                <p className="center">
                    <button className="link" onClick={() => go("login")}>
                        <ArrowLeft size={16} aria-hidden="true" />
                        Back to sign in
                    </button>
                </p>
            ) : (
                <p className="muted center">
                    {register ? "Already registered?" : "Need an account?"}{" "}
                    <button
                        className="link"
                        onClick={() => go(register ? "login" : "register")}
                    >
                        {register ? "Sign in" : "Register"}
                    </button>
                </p>
            )}
        </div>
    );
}
