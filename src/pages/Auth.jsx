import { useEffect, useRef, useState } from "react";
import {
    ArrowLeft,
    Badge,
    ChevronDown,
    ImagePlus,
    LoaderCircle,
    LogIn,
    Mail,
    Minus,
    Plus,
    Send,
    ShoppingCart,
    Shirt,
    X,
} from "lucide-react";
import { supabase } from "../supabase";
import { Modal, Notice } from "../lib/ui.jsx";
import { SCHOOLS } from "../lib/schools.js";
import { compressImage, kb } from "../lib/image.js";
import {
    merchOrderFromSelections,
    merchOrderItems,
    merchOrderLineTotal,
    merchOrderSummary,
    merchOrderTotal,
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
    const [merchCart, setMerchCart] = useState({
        shirtSizes: [],
        lanyardQuantity: 0,
    });
    const [registrationOption, setRegistrationOption] =
        useState("registration_fee");
    const [optionOpen, setOptionOpen] = useState(false);
    const [merchCartOpen, setMerchCartOpen] = useState(false);
    const [gcashCopied, setGcashCopied] = useState(false);
    const needsSizeFeeProof = requiresSizeFeeProof(merch.size);
    const merchOrder = merchOrderFromSelections(
        merchCart.shirtSizes,
        merchCart.lanyardQuantity,
    );
    const merchItems = merchOrderItems(merchOrder);
    const merchSizesComplete = merchCart.shirtSizes.every(Boolean);
    const merchAmount =
        registrationOption === "merch_only"
            ? merchOrderTotal(merchOrder)
            : merchTotal(merchItems, merch.size);

    const chooseRegistrationOption = (option) => {
        if (option === registrationOption) return;
        clearProof();
        clearSizeFeeProof();
        setMerch({ size: "", receipt: null });
        setMerchCart({ shirtSizes: [], lanyardQuantity: 0 });
        setMerchCartOpen(false);
        setMsg(null);
        setRegistrationOption(option);
    };

    const updateMerchQuantity = (item, value) => {
        const quantity = value === "" ? 0 : Number(value);
        if (
            !Number.isSafeInteger(quantity) ||
            quantity < 0 ||
            quantity > 99
        ) {
            setMsg({
                kind: "error",
                text: "Choose a whole number between 0 and 99.",
            });
            return;
        }
        setMsg(null);
        if (item === "shirt") {
            setMerchCart((current) => ({
                ...current,
                shirtSizes: Array.from(
                    { length: quantity },
                    (_, index) => current.shirtSizes[index] || "",
                ),
            }));
        } else {
            setMerchCart((current) => ({
                ...current,
                lanyardQuantity: quantity,
            }));
        }
    };

    const updateShirtSize = (index, update) => {
        setMerchCart((current) => ({
            ...current,
            shirtSizes: current.shirtSizes.map((size, currentIndex) => {
                if (currentIndex !== index) return size;
                const value =
                    typeof update === "function"
                        ? update({ size, receipt: null })
                        : update;
                return value.size;
            }),
        }));
    };

    const changeMerchQuantity = (item, change) => {
        const quantity =
            item === "shirt"
                ? merchCart.shirtSizes.length
                : merchCart.lanyardQuantity;
        updateMerchQuantity(item, quantity + change);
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
            if (
                includesShirt &&
                (registrationOption === "merch_only"
                    ? merchCart.shirtSizes.some((size) => !size)
                    : !merch.size)
            )
                return setMsg({
                    kind: "error",
                    text: "Please choose a size for every shirt.",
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
                        merchSize: includesShirt
                            ? registrationOption === "merch_only"
                                ? merchCart.shirtSizes[0]
                                : merch.size
                            : "",
                        merchItems: selectedMerch,
                        merchOrder:
                            registrationOption === "merch_only"
                                ? merchOrder
                                : null,
                    },
                    setStep,
                );
                clearProof();
                clearSizeFeeProof();
                setMerch({ size: "", receipt: null });
                setMerchCart({ shirtSizes: [], lanyardQuantity: 0 });
                setMerchCartOpen(false);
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
                            <fieldset className="field-group merch-builder">
                                <legend className="group-label">
                                    Build your merch order
                                </legend>
                                <p className="muted small-text">
                                    Select quantities, then choose a size for
                                    each shirt.
                                </p>
                                <div className="merch-product-list">
                                    <div className="merch-product">
                                        <span className="merch-product-icon">
                                            <Shirt
                                                size={21}
                                                aria-hidden="true"
                                            />
                                        </span>
                                        <span className="merch-product-info">
                                            <strong>Event shirt</strong>
                                            <small>₱350 each</small>
                                        </span>
                                        <div
                                            className="merch-stepper"
                                            aria-label="Shirt quantity"
                                        >
                                            <button
                                                type="button"
                                                aria-label="Remove one shirt"
                                                onClick={() =>
                                                    changeMerchQuantity(
                                                        "shirt",
                                                        -1,
                                                    )
                                                }
                                                disabled={
                                                    busy ||
                                                    uploadingProof ||
                                                    merchCart.shirtSizes
                                                        .length === 0
                                                }
                                            >
                                                <Minus
                                                    size={16}
                                                    aria-hidden="true"
                                                />
                                            </button>
                                            <span aria-live="polite">
                                                {merchCart.shirtSizes.length}
                                            </span>
                                            <button
                                                type="button"
                                                aria-label="Add one shirt"
                                                onClick={() =>
                                                    changeMerchQuantity(
                                                        "shirt",
                                                        1,
                                                    )
                                                }
                                                disabled={
                                                    busy ||
                                                    uploadingProof ||
                                                    merchCart.shirtSizes
                                                        .length >= 99
                                                }
                                            >
                                                <Plus
                                                    size={16}
                                                    aria-hidden="true"
                                                />
                                            </button>
                                        </div>
                                    </div>
                                    <div className="merch-product">
                                        <span className="merch-product-icon">
                                            <Badge
                                                size={21}
                                                aria-hidden="true"
                                            />
                                        </span>
                                        <span className="merch-product-info">
                                            <strong>Lanyard</strong>
                                            <small>₱100 each</small>
                                        </span>
                                        <div
                                            className="merch-stepper"
                                            aria-label="Lanyard quantity"
                                        >
                                            <button
                                                type="button"
                                                aria-label="Remove one lanyard"
                                                onClick={() =>
                                                    changeMerchQuantity(
                                                        "lanyard",
                                                        -1,
                                                    )
                                                }
                                                disabled={
                                                    busy ||
                                                    uploadingProof ||
                                                    merchCart.lanyardQuantity ===
                                                        0
                                                }
                                            >
                                                <Minus
                                                    size={16}
                                                    aria-hidden="true"
                                                />
                                            </button>
                                            <span aria-live="polite">
                                                {merchCart.lanyardQuantity}
                                            </span>
                                            <button
                                                type="button"
                                                aria-label="Add one lanyard"
                                                onClick={() =>
                                                    changeMerchQuantity(
                                                        "lanyard",
                                                        1,
                                                    )
                                                }
                                                disabled={
                                                    busy ||
                                                    uploadingProof ||
                                                    merchCart.lanyardQuantity >=
                                                        99
                                                }
                                            >
                                                <Plus
                                                    size={16}
                                                    aria-hidden="true"
                                                />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                {merchCart.shirtSizes.length > 0 && (
                                    <div className="merch-size-list">
                                        <strong className="group-label">
                                            Shirt sizes
                                        </strong>
                                        <div>
                                            {merchCart.shirtSizes.map(
                                                (size, index) => (
                                                    <MerchPicker
                                                        key={index}
                                                        value={{
                                                            size,
                                                            receipt: null,
                                                        }}
                                                        onChange={(update) =>
                                                            updateShirtSize(
                                                                index,
                                                                update,
                                                            )
                                                        }
                                                        disabled={
                                                            busy ||
                                                            uploadingProof
                                                        }
                                                        showProof={false}
                                                        lanyardIncluded={false}
                                                        groupLabel={`Shirt ${index + 1}`}
                                                        onError={(text) =>
                                                            setMsg({
                                                                kind: "error",
                                                                text,
                                                            })
                                                        }
                                                    />
                                                ),
                                            )}
                                        </div>
                                    </div>
                                )}
                                <button
                                    type="button"
                                    className="merch-review-button"
                                    onClick={() => setMerchCartOpen(true)}
                                    disabled={
                                        busy ||
                                        uploadingProof ||
                                        merchItems.length === 0 ||
                                        !merchSizesComplete
                                    }
                                >
                                    <ShoppingCart
                                        size={18}
                                        aria-hidden="true"
                                    />
                                    <span>
                                        {merchSizesComplete
                                            ? "Review cart & payment"
                                            : "Choose all shirt sizes"}
                                    </span>
                                    {merchItems.length > 0 && (
                                        <strong>₱{merchAmount}</strong>
                                    )}
                                </button>
                            </fieldset>
                        )}
                        {registrationOption === "registration_fee" && (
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

                <Modal
                    open={
                        register &&
                        registrationOption === "merch_only" &&
                        merchCartOpen
                    }
                    onClose={() => setMerchCartOpen(false)}
                    title="Review cart & pay"
                    actions={
                        <button
                            type="button"
                            className="primary"
                            onClick={() => setMerchCartOpen(false)}
                        >
                            Done
                        </button>
                    }
                >
                    <div className="merch-checkout">
                        <div className="merch-cart-lines">
                            <strong>Your order</strong>
                            <ul>
                                {merchOrder.map((line) => (
                                    <li
                                        key={`${line.item}-${line.size || "one"}`}
                                    >
                                        <span>
                                            {merchOrderSummary([line])}
                                        </span>
                                        <strong>
                                            ₱{merchOrderLineTotal(line)}
                                        </strong>
                                    </li>
                                ))}
                            </ul>
                            <div className="merch-cart-total">
                                <span>Total amount</span>
                                <strong>₱{merchAmount}</strong>
                            </div>
                        </div>
                        <div className="merch-payment">
                            <img
                                className="merch-payment-qr"
                                src="/gcash-qr.png"
                                alt="GCash QR code for merch payment"
                            />
                            <p className="merch-payee">
                                <strong>VINCE HERO AÑANA ·</strong>{" "}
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
                                    {gcashCopied
                                        ? "Copied!"
                                        : "09156871032"}
                                </button>
                            </p>
                        </div>
                        <p className="muted small-text">
                            After payment, close this window and attach your
                            proof of payment in the registration form.
                        </p>
                    </div>
                </Modal>

                {register && (
                    <div className="field-group">
                        <span className="group-label">
                            {registrationOption === "merch_only"
                                ? merchItems.length
                                    ? `Proof of payment: merch order (₱${merchAmount} total)`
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
