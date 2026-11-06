import { useCallback, useEffect, useState } from "react";
import {
    Check,
    Eye,
    ImageOff,
    Inbox as InboxIcon,
    LoaderCircle,
    Mail,
    Trash2,
    X,
} from "lucide-react";
import { supabase } from "../supabase";
import { callApi } from "../lib/api.js";
import { ConfirmDialog, Modal, Notice } from "../lib/ui.jsx";
import { BUCKET } from "../lib/register.js";
import { useCachedState } from "../lib/cache.js";

const when = (iso) =>
    new Date(iso).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });

const FIELD = {
    full_name: "Name",
    merch_size: "Shirt size",
    merch_proof_path: "Shirt receipt",
    proof_path: "Registration receipt",
    size_fee_proof_path: "3XL+ size-fee proof",
};

// one receipt picture, from a short-lived link
function Pic({ title, path }) {
    const [state, setState] = useState(path ? "loading" : "none");
    const [url, setUrl] = useState("");
    useEffect(() => {
        if (!path) return undefined;
        let off = false;
        supabase.storage
            .from(BUCKET)
            .createSignedUrl(path, 600)
            .then(({ data, error }) => {
                if (off) return;
                if (error || !data?.signedUrl) setState("error");
                else {
                    setUrl(data.signedUrl);
                    setState("ready");
                }
            });
        return () => {
            off = true;
        };
    }, [path]);
    return (
        <div className="proof-block">
            <b>{title}</b>
            <div className="proof">
                {state === "loading" && (
                    <span className="muted">
                        <LoaderCircle
                            size={18}
                            className="spin"
                            aria-hidden="true"
                        />{" "}
                        Loading
                    </span>
                )}
                {state === "none" && (
                    <span className="muted">Nothing on file</span>
                )}
                {state === "error" && (
                    <span className="muted">
                        <ImageOff size={18} aria-hidden="true" /> Could not be
                        loaded
                    </span>
                )}
                {state === "ready" && (
                    <a href={url} target="_blank" rel="noreferrer">
                        <img src={url} alt={title} />
                    </a>
                )}
            </div>
        </div>
    );
}

// the admin sees what is on file next to what the participant wants, then approves or declines
function ChangeReview({ req, onClose, onDecide, busy }) {
    const [current, setCurrent] = useState(null);
    const p = req.payload || {};
    useEffect(() => {
        let off = false;
        supabase
            .from("registrations")
            .select(
                "proof_path, merch_size, merch_proof_path, size_fee_proof_path",
            )
            .eq("user_id", req.user_id)
            .maybeSingle()
            .then(({ data }) => {
                if (!off) setCurrent(data || {});
            });
        return () => {
            off = true;
        };
    }, [req.user_id]);

    return (
        <Modal
            open
            onClose={() => !busy && onClose()}
            title={`Changes from ${req.profiles?.full_name || "a participant"}`}
            busy={busy}
            actions={
                <>
                    <button
                        type="button"
                        className="warn"
                        onClick={() => onDecide("reject")}
                        disabled={busy}
                    >
                        <X size={18} aria-hidden="true" />
                        Decline
                    </button>
                    <button
                        type="button"
                        className="primary ok"
                        onClick={() => onDecide("approve")}
                        disabled={busy}
                    >
                        {busy ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <Check size={18} aria-hidden="true" />
                        )}
                        Approve changes
                    </button>
                </>
            }
        >
            <div className="wide-modal">
                <dl className="kv">
                    {p.full_name && (
                        <div>
                            <dt>{FIELD.full_name}</dt>
                            <dd>
                                {req.profiles?.full_name} → <b>{p.full_name}</b>
                            </dd>
                        </div>
                    )}
                    {p.merch_size && (
                        <div>
                            <dt>{FIELD.merch_size}</dt>
                            <dd>
                                {current === null
                                    ? "…"
                                    : current.merch_size || "none"}{" "}
                                → <b>{p.merch_size}</b>
                            </dd>
                        </div>
                    )}
                </dl>
                {p.proof_path && (
                    <div className="proofs-grid">
                        <Pic
                            title="Registration receipt: on file now"
                            path={current?.proof_path}
                        />
                        <Pic
                            title="Registration receipt: new"
                            path={p.proof_path}
                        />
                    </div>
                )}
                {p.merch_proof_path && (
                    <div className="proofs-grid">
                        <Pic
                            title="Shirt receipt: on file now"
                            path={current?.merch_proof_path}
                        />
                        <Pic
                            title="Shirt receipt: new"
                            path={p.merch_proof_path}
                        />
                    </div>
                )}
                {p.size_fee_proof_path && (
                    <div className="proofs-grid">
                        <Pic
                            title="3XL+ size-fee proof: on file now"
                            path={current?.size_fee_proof_path}
                        />
                        <Pic
                            title="3XL+ size-fee proof: new"
                            path={p.size_fee_proof_path}
                        />
                    </div>
                )}
                <p className="muted small-text">
                    Approving replaces what is on file. The old picture is
                    deleted. Declining deletes the new picture.
                </p>
            </div>
        </Modal>
    );
}

export default function Inbox() {
    // cached: the last list shows instantly, then refreshes in the background
    const [requests, setRequests] = useCachedState("inbox:requests", []);
    const [loaded, setLoaded] = useState(requests.length > 0);
    const [msg, setMsg] = useState(null);
    const [confirm, setConfirm] = useState(null);
    const [working, setWorking] = useState(false);
    const [changes, setChanges] = useCachedState("inbox:changes", []); // shirt receipt removal requests
    const [reviewing, setReviewing] = useState(null); // a profile change being reviewed
    const [decision, setDecision] = useState(null); // { r, action } waiting for confirmation
    const [rejecting, setRejecting] = useState(null); // request waiting for reject confirmation
    const [clearing, setClearing] = useState(null); // { kind: 'one', r } or { kind: 'history' }

    const load = useCallback(async () => {
        const ch = await supabase
            .from("change_requests")
            .select(
                "id, user_id, kind, note, payload, created_at, profiles(full_name, school, participant_no, email)",
            )
            .eq("status", "pending")
            .order("created_at");
        // if the change_requests table is not set up yet, the password requests still work
        if (!ch.error) setChanges(ch.data || []);
        const { data, error } = await supabase
            .from("password_requests")
            .select(
                "id, email, role, status, created_at, resolved_at, profiles(full_name, school, participant_no)",
            )
            .order("created_at", { ascending: false })
            .limit(200);
        if (error) setMsg({ kind: "error", text: error.message });
        else setRequests(data || []);
        setLoaded(true);
    }, []);

    useEffect(() => {
        load();
        const ch = supabase
            .channel("inbox-live")
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "password_requests" },
                load,
            )
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "change_requests" },
                load,
            )
            .subscribe();
        return () => {
            supabase.removeChannel(ch);
        };
    }, [load]);

    const pending = requests
        .filter((r) => r.status === "pending")
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const history = requests.filter((r) => r.status !== "pending");
    const nameOf = (r) => r.profiles?.full_name || r.email;
    const roleLabel = (r) =>
        r.role === "admin" ? "Admin" : r.role === "staff" ? "Volunteer" : "";

    // deletes only the request records, never the accounts. Waiting requests are never cleared here.
    const clear = async () => {
        setWorking(true);
        setMsg(null);
        const q = supabase.from("password_requests").delete();
        const { data, error } =
            clearing.kind === "one"
                ? await q
                      .eq("id", clearing.r.id)
                      .neq("status", "pending")
                      .select("id")
                : await q.neq("status", "pending").select("id");
        // without the delete permission the database removes nothing and reports no error
        if (error || (!data?.length && history.length))
            setMsg({
                kind: "error",
                text: "Could not clear. Run supabase/inbox_delete.sql in Supabase first.",
            });
        else
            setMsg({
                kind: "ok",
                text:
                    clearing.kind === "one"
                        ? "Removed from the list."
                        : "Earlier requests cleared.",
            });
        setWorking(false);
        setClearing(null);
        load();
    };

    const approve = async () => {
        const r = confirm;
        setWorking(true);
        setMsg(null);
        try {
            const out = await callApi("password-requests", {
                action: "approve",
                id: r.id,
            });
            if (out.emailed)
                setMsg({
                    kind: "ok",
                    text: `A reset email was sent to ${r.email}. Ask them to check spam too.`,
                });
            else
                setMsg({
                    kind: "error",
                    text: `The email could not be sent (${out.reason}). Send them this link yourself: ${out.link}`,
                });
        } catch (e) {
            setMsg({ kind: "error", text: e.message });
        }
        setWorking(false);
        setConfirm(null);
        load();
    };

    const decide = async (given) => {
        const { r, action } = given || decision;
        setWorking(true);
        setMsg(null);
        try {
            await callApi("change-requests", { action, id: r.id });
            setMsg({
                kind: "ok",
                text:
                    r.kind === "profile_change"
                        ? action === "approve"
                            ? `The changes from ${r.profiles?.full_name || "the participant"} were applied.`
                            : "Changes declined. Nothing was changed."
                        : action === "approve"
                          ? `The shirt receipt of ${r.profiles?.full_name || "the participant"} was removed. They can send a new one.`
                          : "Request rejected. The receipt stays.",
            });
        } catch (e) {
            setMsg({ kind: "error", text: e.message });
        }
        setWorking(false);
        setDecision(null);
        setReviewing(null);
        load();
    };

    const reject = async (r) => {
        setWorking(true);
        setMsg(null);
        try {
            await callApi("password-requests", { action: "reject", id: r.id });
            setMsg({
                kind: "ok",
                text: `Request from ${nameOf(r)} was rejected.`,
            });
        } catch (e) {
            setMsg({ kind: "error", text: e.message });
        }
        setWorking(false);
        setRejecting(null);
        load();
    };

    return (
        <div className="page narrow-wide">
            <h1>Admin Inbox</h1>
            <p className="muted">
                Participants, volunteers and admins who tapped "Forgot
                password", or edits their profile, or create requests appear
                here. Approving emails them a link to choose a new password.
            </p>

            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

            {changes.length > 0 && (
                <>
                    <h2>Profile change requests ({changes.length})</h2>
                    <ul className="requests">
                        {changes.map((c) => (
                            <li key={c.id} className="request">
                                <div className="who">
                                    <b>
                                        {c.profiles?.full_name || "Participant"}
                                    </b>
                                    <span className="muted">
                                        {[
                                            c.profiles?.participant_no,
                                            c.profiles?.school,
                                        ]
                                            .filter(Boolean)
                                            .join(", ")}
                                    </span>
                                    <span>
                                        {c.kind === "profile_change"
                                            ? `Wants to change: ${Object.keys(
                                                  c.payload || {},
                                              )
                                                  .map((k) =>
                                                      (
                                                          FIELD[k] || k
                                                      ).toLowerCase(),
                                                  )
                                                  .join(", ")}`
                                            : "Wants the shirt receipt removed"}
                                    </span>
                                    {c.note && (
                                        <span className="muted">
                                            “{c.note}”
                                        </span>
                                    )}
                                    <span className="muted small-text">
                                        Asked {when(c.created_at)}
                                    </span>
                                </div>
                                <div className="actions">
                                    {c.kind === "profile_change" ? (
                                        <button
                                            className="primary"
                                            onClick={() => setReviewing(c)}
                                        >
                                            <Eye size={18} aria-hidden="true" />
                                            Review
                                        </button>
                                    ) : (
                                        <>
                                            <button
                                                className="primary"
                                                onClick={() =>
                                                    setDecision({
                                                        r: c,
                                                        action: "approve",
                                                    })
                                                }
                                            >
                                                <Check
                                                    size={18}
                                                    aria-hidden="true"
                                                />
                                                Allow
                                            </button>
                                            <button
                                                onClick={() =>
                                                    setDecision({
                                                        r: c,
                                                        action: "reject",
                                                    })
                                                }
                                            >
                                                <X
                                                    size={18}
                                                    aria-hidden="true"
                                                />
                                                Decline
                                            </button>
                                        </>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <h2>Waiting for you ({pending.length})</h2>
            {loaded && pending.length === 0 && (
                <div className="empty-state">
                    <InboxIcon size={22} aria-hidden="true" />
                    <p>No pending requests. New ones show up here instantly.</p>
                </div>
            )}
            <ul className="requests">
                {pending.map((r) => (
                    <li key={r.id} className="request">
                        <div className="who">
                            <b>{nameOf(r)}</b>
                            <span className="muted">
                                {[
                                    r.profiles?.participant_no,
                                    r.profiles?.school,
                                ]
                                    .filter(Boolean)
                                    .join(", ")}
                            </span>
                            <span className="muted">
                                {r.email}
                                {roleLabel(r) && (
                                    <span className="muted">
                                        {" "}
                                        ({roleLabel(r)})
                                    </span>
                                )}
                            </span>
                            <span className="muted small-text">
                                Asked {when(r.created_at)}
                            </span>
                        </div>
                        <div className="actions">
                            <button
                                className="primary ok"
                                onClick={() => setConfirm(r)}
                            >
                                <Mail size={18} aria-hidden="true" />
                                Approve and send
                            </button>
                            <button onClick={() => setRejecting(r)}>
                                <X size={18} aria-hidden="true" />
                                Reject
                            </button>
                        </div>
                    </li>
                ))}
            </ul>

            {history.length > 0 && (
                <>
                    <div className="row-head">
                        <h2>Earlier</h2>
                        <button
                            type="button"
                            className="small"
                            onClick={() => setClearing({ kind: "history" })}
                        >
                            <Trash2 size={16} aria-hidden="true" />
                            Clear all earlier
                        </button>
                    </div>
                    <ul className="history">
                        {history.map((r) => (
                            <li key={r.id}>
                                <span className="grow">
                                    {nameOf(r)}
                                    <small>{r.email}</small>
                                    {roleLabel(r) && (
                                        <span className="muted">
                                            {" "}
                                            ({roleLabel(r)})
                                        </span>
                                    )}
                                </span>
                                <span className="badge">
                                    {r.status === "approved" ? (
                                        <Check size={14} aria-hidden="true" />
                                    ) : (
                                        <X size={14} aria-hidden="true" />
                                    )}
                                    {r.status === "approved"
                                        ? "Approved"
                                        : "Rejected"}
                                </span>
                                <span className="muted when">
                                    {when(r.resolved_at || r.created_at)}
                                </span>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    aria-label={`Remove ${nameOf(r)} from the list`}
                                    onClick={() =>
                                        setClearing({ kind: "one", r })
                                    }
                                >
                                    <Trash2 size={16} aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <ConfirmDialog
                open={!!confirm}
                title="Send a reset email?"
                confirmLabel="Approve and send"
                icon={Mail}
                busy={working}
                onConfirm={approve}
                onCancel={() => setConfirm(null)}
            >
                {confirm && (
                    <span className="ok-zone">
                        We will email {confirm.email} a link so{" "}
                        {nameOf(confirm)} can choose a new password. Their
                        current password keeps working until they do.
                    </span>
                )}
            </ConfirmDialog>

            <ConfirmDialog
                open={!!clearing}
                title={
                    clearing?.kind === "one"
                        ? "Remove this request?"
                        : "Clear all earlier requests?"
                }
                confirmLabel="Clear"
                icon={Trash2}
                busy={working}
                onConfirm={clear}
                onCancel={() => setClearing(null)}
            >
                <span className="danger-zone">
                    {clearing?.kind === "one"
                        ? "It is only removed from this list. The account and its password are not changed."
                        : "Approved and rejected requests are removed from this list. Waiting requests, accounts and passwords are not changed."}
                </span>
            </ConfirmDialog>

            {reviewing && (
                <ChangeReview
                    req={reviewing}
                    busy={working}
                    onClose={() => setReviewing(null)}
                    onDecide={(action) => decide({ r: reviewing, action })}
                />
            )}

            <ConfirmDialog
                open={!!decision}
                title={
                    decision?.action === "approve"
                        ? "Remove the shirt receipt?"
                        : "Decline this request?"
                }
                confirmLabel={
                    decision?.action === "approve"
                        ? "Remove receipt"
                        : "Decline"
                }
                icon={decision?.action === "approve" ? Trash2 : X}
                busy={working}
                onConfirm={() => decide()}
                onCancel={() => setDecision(null)}
            >
                {decision && (
                    <span
                        className={
                            decision.action === "approve"
                                ? "danger-zone"
                                : "warn-zone"
                        }
                    >
                        {decision.action === "approve"
                            ? `The receipt picture and shirt size of ${decision.r.profiles?.full_name || "this participant"} will be deleted. They can then send a new one. This cannot be undone.`
                            : "The receipt stays as it is."}
                    </span>
                )}
            </ConfirmDialog>

            <ConfirmDialog
                open={!!rejecting}
                title="Reject this request?"
                confirmLabel="Reject"
                icon={X}
                busy={working}
                onConfirm={() => reject(rejecting)}
                onCancel={() => setRejecting(null)}
            >
                {rejecting && (
                    <span className="warn-zone">
                        {`${nameOf(rejecting)} will not get a reset email. Their current password is not changed.`}
                    </span>
                )}
            </ConfirmDialog>
        </div>
    );
}
