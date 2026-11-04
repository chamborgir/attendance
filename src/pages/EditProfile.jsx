import { useCallback, useEffect, useRef, useState } from "react";
import {
    BadgeCheck,
    Clock,
    ImagePlus,
    LoaderCircle,
    Send,
    UserRound,
    X,
} from "lucide-react";
import { supabase } from "../supabase";
import { useAuth } from "../App.jsx";
import { Modal, Notice } from "../lib/ui.jsx";
import { compressImage, kb } from "../lib/image.js";
import { uploadReceipt } from "../lib/register.js";
import { isMerchSize } from "../lib/merch.js";
import MerchPicker from "./MerchPicker.jsx";

const LABEL = {
    full_name: "name",
    merch_size: "shirt size",
    merch_proof_path: "shirt receipt",
    proof_path: "registration receipt",
};
const list = (keys) => keys.map((k) => LABEL[k] || k).join(", ");

// "Edit profile" window for participants (opened from the user menu in the nav bar).
//  - things still empty (shirt size, shirt receipt) are saved right away
//  - things that already have a value (name, registration receipt, an existing shirt size or receipt)
//    are sent to the admin Inbox and change only after the admin approves
export default function EditProfile({ open, onClose }) {
    const { profile } = useAuth();
    const [info, setInfo] = useState(null); // { found, merch_size, has_merch_proof, pending }
    const [name, setName] = useState("");
    const [shirt, setShirt] = useState({ size: "", receipt: null });
    const [regProof, setRegProof] = useState(null);
    const [packing, setPacking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const fileRef = useRef(null);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc("my_profile_state");
        if (error)
            setMsg({
                kind: "error",
                text: "Could not load your details. Refresh the page.",
            });
        else {
            setInfo(data);
            setShirt((v) => ({ ...v, size: v.size || data?.merch_size || "" }));
        }
    }, []);

    // every time the window opens: fresh details from the database
    useEffect(() => {
        if (!open) return;
        setMsg(null);
        setName(profile?.full_name || "");
        load();
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(
        () => () => {
            // free the picture previews when the page is left
            if (regProof?.preview) URL.revokeObjectURL(regProof.preview);
            if (shirt.receipt?.preview)
                URL.revokeObjectURL(shirt.receipt.preview);
        },
        [], // eslint-disable-line react-hooks/exhaustive-deps
    );

    const clearReg = () => {
        if (regProof?.preview) URL.revokeObjectURL(regProof.preview);
        setRegProof(null);
        if (fileRef.current) fileRef.current.value = "";
    };

    const pickReg = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setPacking(true);
        try {
            const out = await compressImage(file);
            if (regProof?.preview) URL.revokeObjectURL(regProof.preview);
            setRegProof({
                ...out,
                size: out.blob.size,
                preview: URL.createObjectURL(out.blob),
            });
        } catch (err) {
            clearReg();
            setMsg({ kind: "error", text: err.message });
        } finally {
            setPacking(false);
        }
    };

    const save = async () => {
        setMsg(null);
        const newName = name.trim();
        if (!newName)
            return setMsg({
                kind: "error",
                text: "Your name cannot be empty.",
            });

        const sizeChanged =
            shirt.size && shirt.size !== (info?.merch_size || "");
        const merchSize = shirt.size.trim().toUpperCase();
        if (sizeChanged && !isMerchSize(merchSize))
            return setMsg({
                kind: "error",
                text: "Enter a valid size (4XL, 5XL, or larger).",
            });
        if (!info?.has_merch_proof && shirt.size && !shirt.receipt) {
            return setMsg({
                kind: "error",
                text: "Attach the proof of payment for your shirt.",
            });
        }
        const nothing =
            newName === profile?.full_name &&
            !sizeChanged &&
            !shirt.receipt &&
            !regProof;
        if (nothing)
            return setMsg({
                kind: "error",
                text: "You have not changed anything.",
            });

        setBusy(true);
        try {
            let merchPath = null;
            let regPath = null;
            if (shirt.receipt) {
                merchPath = `${crypto.randomUUID()}.${shirt.receipt.ext}`;
                await uploadReceipt(merchPath, shirt.receipt.blob);
            }
            if (regProof) {
                regPath = `${crypto.randomUUID()}.${regProof.ext}`;
                await uploadReceipt(regPath, regProof.blob);
            }
            const { data, error } = await supabase.rpc(
                "submit_profile_changes",
                {
                    p_name: newName !== profile?.full_name ? newName : null,
                    p_merch_size: sizeChanged ? merchSize : null,
                    p_merch_proof: merchPath,
                    p_proof: regPath,
                },
            );
            if (error || !data?.ok) {
                throw new Error(
                    data?.error === "size_required"
                        ? "Choose your shirt size first."
                        : data?.error === "invalid"
                          ? "Enter a valid shirt size and check your uploaded receipts."
                        : data?.error === "no_registration"
                          ? "Your registration could not be found. Please contact the organizers."
                          : "Your changes could not be saved. Check your connection and try again.",
                );
            }
            const parts = [];
            if (data.applied?.length)
                parts.push(`Saved: ${list(data.applied)}.`);
            if (data.requested?.length)
                parts.push(
                    `Sent to the organizers for approval: ${list(data.requested)}. They change after it is approved.`,
                );
            setMsg({ kind: "ok", text: parts.join(" ") || "Done." });
            setShirt({ size: shirt.size, receipt: null });
            clearReg();
            await load();
        } catch (e) {
            setMsg({ kind: "error", text: e.message });
        } finally {
            setBusy(false);
        }
    };

    const initials = (profile?.full_name || "?")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join("");
    const pending = info?.pending || [];

    return (
        <Modal
            open={!!open}
            onClose={() => !busy && onClose()}
            title="Edit profile"
            busy={busy}
            actions={
                <>
                    <button type="button" onClick={onClose} disabled={busy}>
                        Close
                    </button>
                    <button
                        type="button"
                        className="primary"
                        onClick={save}
                        disabled={busy || packing || !info}
                    >
                        {busy ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <Send size={18} aria-hidden="true" />
                        )}
                        Save changes
                    </button>
                </>
            }
        >
            <div className="wide-modal edit-profile">
                <div className="ep-hero">
                    <span className="ep-avatar" aria-hidden="true">
                        {initials || <UserRound size={22} />}
                    </span>
                    <div>
                        <strong>{profile?.full_name}</strong>
                        <span className="muted small-text">
                            {[profile?.participant_no, profile?.school]
                                .filter(Boolean)
                                .join(" · ")}
                        </span>
                    </div>
                </div>

                <p className="ep-note"></p>

                {pending.length > 0 && (
                    <div className="ep-pending">
                        <Clock size={16} aria-hidden="true" />
                        Waiting for approval: {list(pending)}
                    </div>
                )}

                <section className="ep-section">
                    <h3>Personal details</h3>
                    <label>
                        Full name
                        <input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            maxLength={120}
                            autoComplete="name"
                            disabled={busy}
                        />
                    </label>
                    <span className="ep-tag">Changes need approval</span>
                </section>

                <section className="ep-section">
                    <h3>
                        Event shirt{" "}
                        <span className="muted small-text">
                            (lanyard included)
                        </span>
                    </h3>
                    <div className="ep-status">
                        {info?.merch_size ? (
                            <span className="ep-chip ok">
                                <BadgeCheck size={14} aria-hidden="true" /> Size{" "}
                                {info.merch_size}
                            </span>
                        ) : (
                            <span className="ep-chip">No size yet</span>
                        )}
                        {info?.has_merch_proof ? (
                            <span className="ep-chip ok">
                                <BadgeCheck size={14} aria-hidden="true" />{" "}
                                Receipt on file
                            </span>
                        ) : (
                            <span className="ep-chip">No receipt yet</span>
                        )}
                    </div>
                    <MerchPicker
                        value={shirt}
                        onChange={setShirt}
                        disabled={busy}
                        onError={(text) => setMsg({ kind: "error", text })}
                    />
                    <span className="ep-tag">
                        {info?.merch_size || info?.has_merch_proof
                            ? "Empty parts are saved now. Changing what is on file needs approval."
                            : "Saved right away."}
                    </span>
                </section>

                <section className="ep-section">
                    <h3>Registration receipt</h3>
                    <div className="ep-status">
                        <span className="ep-chip ok">
                            <BadgeCheck size={14} aria-hidden="true" /> On file
                        </span>
                    </div>
                    <div className="field-group">
                        <span className="group-label">
                            Send a new picture to replace it
                        </span>
                        <input
                            ref={fileRef}
                            id="edit-reg-proof"
                            className="sr"
                            type="file"
                            accept="image/*"
                            onChange={pickReg}
                            disabled={busy || packing}
                        />
                        {!regProof ? (
                            <label
                                htmlFor="edit-reg-proof"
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
                                        : "Attach a new screenshot of your registration receipt"}
                                </span>
                            </label>
                        ) : (
                            <div className="proof-preview">
                                <img
                                    src={regProof.preview}
                                    alt="New registration receipt"
                                />
                                <div>
                                    <strong>Ready to send</strong>
                                    <span className="muted small-text">
                                        Reduced from {kb(regProof.originalSize)}{" "}
                                        to {kb(regProof.size)}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    onClick={clearReg}
                                    disabled={busy}
                                    aria-label="Remove picture"
                                >
                                    <X size={18} aria-hidden="true" />
                                </button>
                            </div>
                        )}
                    </div>
                    <span className="ep-tag">Changes need approval</span>
                </section>

                {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
            </div>
        </Modal>
    );
}
