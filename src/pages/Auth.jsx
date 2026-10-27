import { useRef, useState } from "react";
import {
    ArrowLeft,
    ImagePlus,
    LoaderCircle,
    LogIn,
    Mail,
    QrCode,
    Send,
    X,
} from "lucide-react";
import { supabase } from "../supabase";
import { Notice } from "../lib/ui.jsx";
import { SCHOOLS } from "../lib/schools.js";
import { compressImage, kb } from "../lib/image.js";
import { savedRegistration, submitRegistration } from "../lib/register.js";
import RegistrationStatus from "./RegistrationStatus.jsx";
import MerchPicker from "./MerchPicker.jsx";

const COPY = {
    register: {
        title: "Register for the 25th Regional Math Wizard (RMW) and 39th Regional Quiz Show (RQS)",
        lead: "Attach your proof of payment and choose your shirt size, with its own proof of payment. Once the organizers approve it, we email you a link to activate your account.",
    },
    login: { title: "Welcome back", lead: "Sign in to see your QR code." },
    forgot: {
        title: "Forgot your password?",
        lead: "Send a request to the organizers. Once they approve it, a link to choose a new password is emailed to you.",
    },
};

export default function Auth() {
    const [mode, setMode] = useState(() =>
        savedRegistration() ? "status" : "register",
    );
    const [f, setF] = useState({
        name: "",
        school: "",
        participantType: "",
        category: "",
        email: "",
        password: "",
    });
    const [proof, setProof] = useState(null); // { blob, ext, size, originalSize, preview }
    const [packing, setPacking] = useState(false);
    const [step, setStep] = useState("");
    const [msg, setMsg] = useState(null);
    const [busy, setBusy] = useState(false);
    const fileRef = useRef(null);
    const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
    const register = mode === "register";
    const forgot = mode === "forgot";
    const [merch, setMerch] = useState({ size: "", receipt: null });

    const go = (next) => {
        setMode(next);
        setMsg(null);
    };

    const clearProof = () => {
        if (proof?.preview) URL.revokeObjectURL(proof.preview);
        setProof(null);
        if (fileRef.current) fileRef.current.value = "";
    };

    const pick = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setMsg(null);
        setPacking(true);
        try {
            const out = await compressImage(file);
            if (proof?.preview) URL.revokeObjectURL(proof.preview);
            setProof({
                ...out,
                size: out.blob.size,
                preview: URL.createObjectURL(out.blob),
            });
        } catch (err) {
            clearProof();
            setMsg({ kind: "error", text: err.message });
        } finally {
            setPacking(false);
        }
    };

    const submit = async (e) => {
        e.preventDefault();
        setMsg(null);

        if (register) {
            if (
                !f.name.trim() ||
                !f.school ||
                !f.participantType ||
                !f.category ||
                !f.email.trim() ||
                !f.password
            ) {
                return setMsg({
                    kind: "error",
                    text: "Please fill in every field.",
                });
            }
            if (!proof)
                return setMsg({
                    kind: "error",
                    text: "Please attach your proof of payment.",
                });
            if (!merch.size)
                return setMsg({
                    kind: "error",
                    text: "Please choose your shirt size.",
                });
            if (!merch.receipt)
                return setMsg({
                    kind: "error",
                    text: "Please attach the proof of payment for your shirt.",
                });
            setBusy(true);
            try {
                await submitRegistration(
                    {
                        name: f.name.trim(),
                        school: f.school,
                        participantType: f.participantType,
                        category: f.category,
                        email: f.email,
                        password: f.password,
                        proof,
                        merchSize: merch.size,
                        merchProof: merch.receipt,
                    },
                    setStep,
                );
                clearProof();
                setMerch({ size: "", receipt: null });
                setMode("status");
            } catch (err) {
                setMsg({
                    kind: "error",
                    text: err.code
                        ? err.message
                        : "Could not send your registration. Check your connection and tap the button again. Nothing will be duplicated.",
                });
            } finally {
                setBusy(false);
                setStep("");
            }
            return;
        }

        setBusy(true);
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
                text: "Request sent. If that email is registered, the organizers will review it and email you a link to choose a new password.",
            });
        }

        const { error } = await supabase.auth.signInWithPassword({
            email: f.email.trim(),
            password: f.password,
        });
        setBusy(false);
        if (error) {
            setMsg({
                kind: "error",
                text: /not confirmed/i.test(error.message)
                    ? "Your account is not active yet. It becomes active after the organizers approve it and you tap the activation link in your email."
                    : error.message,
            });
        }
    };

    if (mode === "status") {
        return (
            <div className="auth">
                <div className="logo">
                    <QrCode size={26} aria-hidden="true" />
                </div>
                <RegistrationStatus
                    onSignIn={() => go("login")}
                    onRegisterAgain={() => go("register")}
                />
            </div>
        );
    }

    const emailField = (
        <label>
            Email
            <input
                required
                type="email"
                value={f.email}
                onChange={set("email")}
                autoComplete="email"
                maxLength={254}
            />
        </label>
    );

    const SubmitIcon = forgot ? Mail : register ? Send : LogIn;
    const label = busy
        ? step === "upload"
            ? "Uploading proof"
            : step === "save"
              ? "Saving registration"
              : "Please wait"
        : forgot
          ? "Send request"
          : register
            ? "Submit registration"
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
                                maxLength={120}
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
                        <label>
                            Participant
                            <select
                                required
                                value={f.participantType}
                                onChange={set("participantType")}
                            >
                                <option value="" disabled>
                                    Select one
                                </option>
                                <option value="Coach">Coach</option>
                                <option value="Quizzer">Quizzer</option>
                                <option value="Student">Student</option>
                            </select>
                        </label>
                        <label>
                            Quizzer type
                            <select
                                required
                                value={f.category}
                                onChange={set("category")}
                            >
                                <option value="" disabled>
                                    Select one
                                </option>
                                <option value="RMW">RMW</option>
                                <option value="RQS">RQS</option>
                                <option value="RMW & RQS">RMW & RQS</option>
                                <option value="None">None</option>
                            </select>
                        </label>
                    </>
                )}
                {!register && emailField}

                {register && (
                    <MerchPicker
                        value={merch}
                        onChange={setMerch}
                        disabled={busy || packing}
                        onError={(text) => setMsg({ kind: "error", text })}
                    />
                )}

                {register && (
                    <div className="field-group">
                        <span className="group-label">
                            Proof of payment: registration
                        </span>
                        <input
                            ref={fileRef}
                            id="proof"
                            className="sr"
                            type="file"
                            accept="image/*"
                            onChange={pick}
                            disabled={busy || packing}
                        />
                        {!proof ? (
                            <label
                                htmlFor="proof"
                                className={
                                    "dropzone" + (packing ? " busy" : "")
                                }
                            >
                                {packing ? (
                                    <LoaderCircle
                                        size={22}
                                        className="spin"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <ImagePlus size={22} aria-hidden="true" />
                                )}
                                <span>
                                    {packing
                                        ? "Shrinking your picture"
                                        : "Attach a screenshot or photo of your receipt"}
                                </span>
                            </label>
                        ) : (
                            <div className="proof-preview">
                                <img
                                    src={proof.preview}
                                    alt="Your proof of payment"
                                />
                                <div>
                                    <strong>Ready to send</strong>
                                    <span className="muted small-text">
                                        Reduced from {kb(proof.originalSize)} to{" "}
                                        {kb(proof.size)}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    onClick={clearProof}
                                    disabled={busy}
                                    aria-label="Remove picture"
                                >
                                    <X size={18} aria-hidden="true" />
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {register && emailField}

                {register && (
                    <label>
                        Password
                        <input
                            required
                            type="password"
                            minLength={8}
                            maxLength={72}
                            value={f.password}
                            onChange={set("password")}
                            autoComplete="new-password"
                        />
                        <span className="muted small-text">
                            At least 8 characters. You will use it to sign in
                            after your registration is approved.
                        </span>
                    </label>
                )}
                {mode === "login" && (
                    <label>
                        Password
                        <input
                            required
                            type="password"
                            value={f.password}
                            onChange={set("password")}
                            autoComplete="current-password"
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
                <button className="primary" disabled={busy || packing}>
                    {busy ? (
                        <LoaderCircle
                            size={18}
                            className="spin"
                            aria-hidden="true"
                        />
                    ) : (
                        <SubmitIcon size={18} aria-hidden="true" />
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
                    {register
                        ? "Already have an account?"
                        : "Need to register?"}{" "}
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
