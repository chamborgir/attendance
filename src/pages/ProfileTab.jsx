import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, LoaderCircle, Send, Shirt } from "lucide-react";
import { supabase } from "../supabase";
import { useAuth } from "../App.jsx";
import { ConfirmDialog, Notice } from "../lib/ui.jsx";
import { uploadReceipt } from "../lib/register.js";
import MerchPicker from "./MerchPicker.jsx";

// "Profile" tab for participants: see their details and add the shirt size + receipt.
// A receipt that was sent cannot be removed here: the participant asks the admin, who gets it in the Inbox.
export default function ProfileTab() {
    const { profile } = useAuth();
    const [info, setInfo] = useState(null); // { found, size, has_proof, removal_pending }
    const [value, setValue] = useState({ size: "", receipt: null });
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const [asking, setAsking] = useState(false);
    const [note, setNote] = useState("");

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc("my_merch");
        if (error)
            setMsg({
                kind: "error",
                text: "Could not load your shirt details. Refresh the page.",
            });
        else setInfo(data);
    }, []);
    useEffect(() => {
        load();
    }, [load]);

    const send = async () => {
        if (!value.size || !value.receipt) {
            return setMsg({
                kind: "error",
                text: "Choose a size and attach the receipt for the shirt.",
            });
        }
        setBusy(true);
        setMsg(null);
        try {
            // a fresh random name; the same pick is not uploaded twice if the tap is repeated
            const path = `${crypto.randomUUID()}.${value.receipt.ext}`;
            await uploadReceipt(path, value.receipt.blob);
            const { data, error } = await supabase.rpc("set_my_merch", {
                p_size: value.size,
                p_proof: path,
            });
            if (error || !data?.ok) {
                const why = data?.error;
                throw new Error(
                    why === "already_sent"
                        ? "A shirt receipt is already on file. Ask the admin to remove it first."
                        : why === "no_registration"
                          ? "Your registration could not be found. Please contact the organizers."
                          : "Could not save your shirt receipt. Check your connection and try again.",
                );
            }
            setValue({ size: "", receipt: null });
            setMsg({
                kind: "ok",
                text: "Thank you. Your shirt size and receipt were sent to the organizers.",
            });
            await load();
        } catch (e) {
            setMsg({ kind: "error", text: e.message });
        } finally {
            setBusy(false);
        }
    };

    const askRemoval = async () => {
        setBusy(true);
        setMsg(null);
        const { data, error } = await supabase.rpc("request_merch_removal", {
            p_note: note,
        });
        setBusy(false);
        setAsking(false);
        setNote("");
        if (error || !data?.ok)
            setMsg({
                kind: "error",
                text: "Could not send your request. Try again.",
            });
        else {
            setMsg({
                kind: "ok",
                text: "Request sent. The admin will review it.",
            });
            load();
        }
    };

    return (
        <section className="profile-tab">
            <h2>My profile</h2>
            <dl className="kv">
                <div>
                    <dt>Name</dt>
                    <dd>{profile?.full_name}</dd>
                </div>
                {profile?.merch_only ? (
                    <>
                        <div>
                            <dt>Participant number</dt>
                            <dd>N/A</dd>
                        </div>
                        <div>
                            <dt>QR code</dt>
                            <dd>N/A</dd>
                        </div>
                    </>
                ) : (
                    <div>
                        <dt>Number</dt>
                        <dd>{profile?.participant_no}</dd>
                    </div>
                )}
                <div>
                    <dt>School</dt>
                    <dd>{profile?.school}</dd>
                </div>
                <div>
                    <dt>Email</dt>
                    <dd>{profile?.email}</dd>
                </div>
            </dl>

            <h2>
                <Shirt size={18} aria-hidden="true" /> Event shirt
            </h2>
            {!info && (
                <p className="muted">
                    <LoaderCircle
                        size={16}
                        className="spin"
                        aria-hidden="true"
                    />{" "}
                    Loading
                </p>
            )}

            {info?.has_proof && (
                <div className="card">
                    <p>
                        <BadgeCheck size={18} aria-hidden="true" /> Size{" "}
                        <b>{info.size}</b>. Your shirt receipt was sent.
                    </p>
                    {info.removal_pending ? (
                        <p className="muted">
                            You asked the admin to remove it. Waiting for their
                            answer.
                        </p>
                    ) : (
                        <>
                            <p className="muted small-text">
                                You cannot remove it yourself. If you sent the
                                wrong picture or size, ask the admin.
                            </p>
                            <button
                                type="button"
                                onClick={() => setAsking(true)}
                                disabled={busy}
                            >
                                Ask the admin to remove it
                            </button>
                        </>
                    )}
                </div>
            )}

            {info && !info.has_proof && (
                <div className="card">
                    <p className="muted">
                        Did not send your shirt receipt when you registered? Add
                        it here.
                    </p>
                    <MerchPicker
                        value={value}
                        onChange={setValue}
                        disabled={busy}
                        onError={(text) => setMsg({ kind: "error", text })}
                    />
                    {value.size && (
                        <button
                            type="button"
                            className="primary"
                            onClick={send}
                            disabled={busy || !value.receipt}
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
                            Send to the organizers
                        </button>
                    )}
                    <p className="muted small-text">
                        Once sent, it cannot be removed without the admin's
                        permission.
                    </p>
                </div>
            )}

            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

            <ConfirmDialog
                open={asking}
                title="Ask the admin to remove it?"
                confirmLabel="Send request"
                icon={Send}
                busy={busy}
                onCancel={() => setAsking(false)}
                onConfirm={askRemoval}
            >
                <span>
                    The admin will see your request in their inbox. Until they
                    approve it, your receipt stays.
                    <textarea
                        className="note"
                        rows={3}
                        maxLength={500}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Why? (optional)"
                    />
                </span>
            </ConfirmDialog>
        </section>
    );
}
