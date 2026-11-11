import { useEffect, useRef, useState } from "react";
import {
    ArrowLeft,
    ChevronDown,
    ImagePlus,
    LoaderCircle,
    LogIn,
    Mail,
    Send,
    X,
} from "lucide-react";
import { supabase } from "../supabase";
import { Modal, Notice } from "../lib/ui.jsx";
import { SCHOOLS } from "../lib/schools.js";
import { compressImage, kb } from "../lib/image.js";
import {
    MERCH_ITEMS,
    merchTotal,
    requiresSizeFeeProof,
} from "../lib/merch.js";
import {
    hasAccount,
    markHasAccount,
    savedRegistration,
    submitRegistration,
} from "../lib/register.js";
import RegistrationStatus from "./RegistrationStatus.jsx";
import MerchPicker from "./MerchPicker.jsx";

const COPY = {
    register: {
        title: "21st Regional Student Conference Registration",
        lead: "Submit your details for admin review. If approved, you’ll receive an email to activate your account.",
    },
    login: { title: "Welcome back", lead: "Sign in to see your QR code." },
    forgot: {
        title: "Forgot your password?",
        lead: "Send a request to the admins. Once they approve it, a link to choose a new password is emailed to you.",
    },
};

// Event picture behind the page header, with the page title sitting on its lower half
function AuthHero({ title }) {
    return (
        <header className="auth-hero">
            <div className="auth-hero-bg" aria-hidden="true" />
            {title && <h1>{title}</h1>}
        </header>
    );
}

export default function Auth() {
    const [mode, setMode] = useState(() =>
        new URLSearchParams(window.location.search).get("mode") === "login"
            ? "login"
            : savedRegistration()
              ? "status"
              : hasAccount()
                ? "login"
                : "register",
    );
    const [f, setF] = useState({
        name: "",
        school: "",
        participantType: "",
        email: "",
        password: "",
    });
    const [proof, setProof] = useState(null); // { blob, ext, size, originalSize, preview }
    const [packing, setPacking] = useState(false);
    const [sizeFeeProof, setSizeFeeProof] = useState(null);
    const [sizeFeePacking, setSizeFeePacking] = useState(false);
    const [step, setStep] = useState("");
    const [msg, setMsg] = useState(null);
    const [busy, setBusy] = useState(false);
    const fileRef = useRef(null);
    const sizeFeeFileRef = useRef(null);
    const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
    const register = mode === "register";
    const forgot = mode === "forgot";
    const [merch, setMerch] = useState({ size: "", receipt: null });
    const [merchItems, setMerchItems] = useState([]);
    const [registrationOption, setRegistrationOption] =
        useState("registration_fee");
    const [optionOpen, setOptionOpen] = useState(false);
    const [gcashCopied, setGcashCopied] = useState(false);
    const needsSizeFeeProof = requiresSizeFeeProof(merch.size);

    const chooseRegistrationOption = (option) => {
        if (option === registrationOption) return;
        clearProof();
        clearSizeFeeProof();
        setMerch({ size: "", receipt: null });
        setMerchItems([]);
        setMsg(null);
        setRegistrationOption(option);
    };

    const toggleMerchItem = (item) => {
        setMerchItems((current) =>
            MERCH_ITEMS.filter((value) =>
                current.includes(value) ? value !== item : value === item,
            ),
        );
        if (item === "shirt" && merchItems.includes("shirt")) {
            setMerch((current) => ({ ...current, size: "" }));
        }
    };

    const go = (next) => {
        setMode(next);
        setMsg(null);
    };

    const clearProof = () => {
        if (proof?.preview) URL.revokeObjectURL(proof.preview);
        setProof(null);
        if (fileRef.current) fileRef.current.value = "";
    };

    const clearSizeFeeProof = () => {
        if (sizeFeeProof?.preview) URL.revokeObjectURL(sizeFeeProof.preview);
        setSizeFeeProof(null);
        if (sizeFeeFileRef.current) sizeFeeFileRef.current.value = "";
    };

    const copyGcashNumber = async () => {
        try {
            await navigator.clipboard.writeText("09156871032");
            setGcashCopied(true);
            window.setTimeout(() => setGcashCopied(false), 1800);
        } catch {
            setMsg({
                kind: "error",
                text: "Could not copy the GCash number. Please copy it manually.",
            });
        }
    };

    useEffect(() => {
        if (needsSizeFeeProof || !sizeFeeProof) return;
        if (sizeFeeProof.preview) URL.revokeObjectURL(sizeFeeProof.preview);
        setSizeFeeProof(null);
        if (sizeFeeFileRef.current) sizeFeeFileRef.current.value = "";
    }, [needsSizeFeeProof, sizeFeeProof]);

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

    const pickSizeFeeProof = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setMsg(null);
        setSizeFeePacking(true);
        try {
            const out = await compressImage(file);
            if (sizeFeeProof?.preview)
                URL.revokeObjectURL(sizeFeeProof.preview);
            setSizeFeeProof({
                ...out,
                size: out.blob.size,
                preview: URL.createObjectURL(out.blob),
            });
        } catch (err) {
            clearSizeFeeProof();
            setMsg({ kind: "error", text: err.message });
        } finally {
            setSizeFeePacking(false);
        }
    };

    const submit = async (e) => {
        e.preventDefault();
        setMsg(null);

        if (register) {
            if (
                !f.name.trim() ||
                !f.school ||
                (registrationOption === "registration_fee" &&
                    !f.participantType) ||
                !f.email.trim() ||
                !f.password
            ) {
                return setMsg({
                    kind: "error",
                    text: "Please fill in every field.",
                });
            }
            const selectedMerch =
                registrationOption === "merch_only"
                    ? merchItems
                    : ["shirt", "lanyard"];
            const includesShirt = selectedMerch.includes("shirt");
            if (registrationOption === "merch_only" && !selectedMerch.length)
                return setMsg({
                    kind: "error",
                    text: "Choose a shirt, a lanyard, or both.",
                });
            if (includesShirt && !merch.size)
                return setMsg({
                    kind: "error",
                    text: "Please choose your shirt size.",
                });
            if (
                registrationOption === "registration_fee" &&
                includesShirt &&
                needsSizeFeeProof &&
                !sizeFeeProof
            )
                return setMsg({
                    kind: "error",
                    text: "Please attach proof of payment for the ₱100 3XL+ size fee.",
                });
            if (!proof)
                return setMsg({
                    kind: "error",
                    text: "Please attach your proof of payment.",
                });
            setBusy(true);
            try {
                await submitRegistration(
                    {
                        name: f.name.trim(),
                        school: f.school,
                        participantType:
                            registrationOption === "merch_only"
                                ? "Student"
                                : f.participantType,
                        registrationOption,
                        email: f.email,
                        password: f.password,
                        proof,
                        sizeFeeProof:
                            registrationOption === "registration_fee" &&
                            includesShirt &&
                            needsSizeFeeProof
                                ? sizeFeeProof
                                : null,
                        merchSize: includesShirt ? merch.size : "",
                        merchItems: selectedMerch,
                    },
                    setStep,
                );
                clearProof();
                clearSizeFeeProof();
                setMerch({ size: "", receipt: null });
                setMode("status");
            } catch (err) {
                setMsg({
                    kind: "error",
                    text:
                        err.message ||
                        "Could not send your registration. Check your connection and tap the button again. Nothing will be duplicated.",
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
        if (!error) markHasAccount();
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
                <AuthHero />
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
            {register && (
                <span className="muted small-text email-hint">
                    Double-check your email address.
                </span>
            )}
        </label>
    );

    const SubmitIcon = forgot ? Mail : register ? Send : LogIn;
    const uploadingProof = packing || sizeFeePacking;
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
            <AuthHero title={COPY[mode].title} />
            <p className="muted lead">{COPY[mode].lead}</p>

            <form className="card" onSubmit={submit}>
                {register && (
                    <>
                        <div className="field-group">
                            <span className="group-label">
                                Registration option
                            </span>
                            <button
                                type="button"
                                className="registration-option-trigger"
                                onClick={() => setOptionOpen(true)}
                                disabled={busy}
                            >
                                <span>
                                    <strong>
                                        {registrationOption === "merch_only"
                                            ? "Merch Only"
                                            : "Registration Fee"}
                                    </strong>
                                    <small>
                                        {registrationOption === "merch_only"
                                            ? "Choose a shirt, lanyard, or both; no participant number or QR code"
                                            : "Conference participation with an included shirt"}
                                    </small>
                                </span>
                                <ChevronDown size={18} aria-hidden="true" />
                            </button>
                        </div>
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
                        {registrationOption === "registration_fee" && (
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
                                    <option value="Delegate">Delegate</option>
                                    <option value="Volunteer">Volunteer</option>
                                </select>
                            </label>
                        )}
                    </>
                )}
                {!register && emailField}

                {register && (
                    <>
                        {registrationOption === "merch_only" && (
                            <fieldset className="field-group merch-options">
                                <legend className="group-label">
                                    Choose your merch
                                </legend>
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={merchItems.includes("shirt")}
                                        onChange={() =>
                                            toggleMerchItem("shirt")
                                        }
                                        disabled={busy || uploadingProof}
                                    />
                                    Shirt · ₱350
                                </label>
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={merchItems.includes("lanyard")}
                                        onChange={() =>
                                            toggleMerchItem("lanyard")
                                        }
                                        disabled={busy || uploadingProof}
                                    />
                                    Lanyard · ₱100
                                </label>
                            </fieldset>
                        )}
                        {(registrationOption === "registration_fee" ||
                            merchItems.includes("shirt")) && (
                            <MerchPicker
                                value={merch}
                                onChange={setMerch}
                                disabled={busy || uploadingProof}
                                showProof={false}
                                groupLabel={
                                    registrationOption === "merch_only"
                                        ? "Shirt size"
                                        : "Event shirt (included with registration)"
                                }
                                onError={(text) =>
                                    setMsg({ kind: "error", text })
                                }
                            />
                        )}
                    </>
                )}

                {register &&
                    registrationOption === "registration_fee" &&
                    needsSizeFeeProof && (
                    <div className="field-group">
                        <span className="group-label">
                            ₱100 3XL+ payment · GCash
                        </span>
                        <p className="muted small-text">
                            VINCE HERO AÑANA ·{" "}
                            <button
                                type="button"
                                className="link"
                                onClick={copyGcashNumber}
                                aria-label={
                                    gcashCopied
                                        ? "GCash number copied"
                                        : "Copy GCash number 09156871032"
                                }
                            >
                                {gcashCopied ? "Copied!" : "09156871032"}
                            </button>
                        </p>
                        <input
                            ref={sizeFeeFileRef}
                            id="size-fee-proof"
                            className="sr"
                            type="file"
                            accept="image/*"
                            onChange={pickSizeFeeProof}
                            disabled={busy || sizeFeePacking}
                        />
                        {!sizeFeeProof ? (
                            <label
                                htmlFor="size-fee-proof"
                                className={
                                    "dropzone" + (sizeFeePacking ? " busy" : "")
                                }
                            >
                                {sizeFeePacking ? (
                                    <LoaderCircle
                                        size={22}
                                        className="spin"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <ImagePlus size={22} aria-hidden="true" />
                                )}
                                <span>
                                    {sizeFeePacking
                                        ? "Shrinking your picture"
                                        : "Attach proof of the additional ₱100 payment"}
                                </span>
                            </label>
                        ) : (
                            <div className="proof-preview">
                                <img
                                    src={sizeFeeProof.preview}
                                    alt="Proof of payment for the 3XL+ size fee"
                                />
                                <div>
                                    <strong>Ready to send</strong>
                                    <span className="muted small-text">
                                        3XL+ size fee payment proof
                                    </span>
                                    <span className="muted small-text">
                                        Reduced from{" "}
                                        {kb(sizeFeeProof.originalSize)} to{" "}
                                        {kb(sizeFeeProof.size)}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    onClick={clearSizeFeeProof}
                                    disabled={busy}
                                    aria-label="Remove 3XL+ size fee proof"
                                >
                                    <X size={18} aria-hidden="true" />
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {register && registrationOption === "merch_only" && (
                    <div className="field-group merch-payment">
                        <img
                            className="merch-payment-qr"
                            src="/gcash-qr.png"
                            alt="GCash QR code for merch payment"
                        />
                        {merchItems.length > 0 && (
                            <p className="muted small-text">
                                Total amount: ₱
                                {merchTotal(merchItems, merch.size)}
                            </p>
                        )}
                        <p className="muted small-text">
                            VINCE HERO AÑANA ·{" "}
                            <button
                                type="button"
                                className="link"
                                onClick={copyGcashNumber}
                                aria-label={
                                    gcashCopied
                                        ? "GCash number copied"
                                        : "Copy GCash number 09156871032"
                                }
                            >
                                {gcashCopied ? "Copied!" : "09156871032"}
                            </button>
                        </p>
                    </div>
                )}

                {register && (
                    <div className="field-group">
                        <span className="group-label">
                            {registrationOption === "merch_only"
                                ? merchItems.length
                                    ? `Proof of payment: merch order (₱${merchTotal(merchItems, merch.size)} total)`
                                    : "Proof of payment: merch order"
                                : "Proof of payment: registration fee (shirt included)"}
                        </span>
                        <input
                            ref={fileRef}
                            id="proof"
                            className="sr"
                            type="file"
                            accept="image/*"
                            onChange={pick}
                            disabled={busy || uploadingProof}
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
                                        : registrationOption === "merch_only"
                                          ? "Attach a screenshot of payment for the selected merch"
                                          : "Attach a screenshot or photo of your registration-fee payment"}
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
                                        {registrationOption === "merch_only"
                                            ? "Merch-only payment proof"
                                            : "Registration-fee payment proof; shirt included"}
                                    </span>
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
                        <span className="muted small-text password-hint">
                            At least 8 characters.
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
                <button className="primary" disabled={busy || uploadingProof}>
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

            <Modal
                open={register && optionOpen}
                onClose={() => setOptionOpen(false)}
                title="Choose registration option"
                actions={
                    <button type="button" onClick={() => setOptionOpen(false)}>
                        Close
                    </button>
                }
            >
                <fieldset className="registration-options">
                    <legend>Select one option</legend>
                    <label className="registration-option">
                        <input
                            type="radio"
                            name="registration-option"
                            value="registration_fee"
                            checked={registrationOption === "registration_fee"}
                            onChange={() => {
                                chooseRegistrationOption("registration_fee");
                                setOptionOpen(false);
                            }}
                        />
                        <span>
                            <strong>Registration Fee</strong>
                            <small>
                                Register as a conference participant. The event
                                shirt is included.
                            </small>
                        </span>
                    </label>
                    <label className="registration-option">
                        <input
                            type="radio"
                            name="registration-option"
                            value="merch_only"
                            checked={registrationOption === "merch_only"}
                            onChange={() => {
                                chooseRegistrationOption("merch_only");
                                setOptionOpen(false);
                            }}
                        />
                        <span>
                            <strong>Merch Only</strong>
                            <small>
                                Choose a shirt, a lanyard, or both. No
                                participant number or QR code.
                            </small>
                        </span>
                    </label>
                </fieldset>
            </Modal>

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
