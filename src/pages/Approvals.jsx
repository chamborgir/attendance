import { useCallback, useEffect, useMemo, useState } from "react";
import {
    BadgeCheck,
    Check,
    ChevronRight,
    CircleAlert,
    Clock,
    Copy,
    ExternalLink,
    ImageOff,
    LoaderCircle,
    Mail,
    X,
} from "lucide-react";
import { supabase } from "../supabase";
import { callApi } from "../lib/api.js";
import { BUCKET } from "../lib/register.js";
import { Modal, Notice, SearchInput, Segmented } from "../lib/ui.jsx";
import { MoreButton, formatTime, usePaging } from "../lib/table.jsx";
import { useCachedState } from "../lib/cache.js";
import {
    merchOrderSizeSummary,
    merchOrderSummary,
    merchOrderTotal,
    merchTotal,
} from "../lib/merch.js";

const COLUMNS =
    "id, full_name, school, participant_type, registration_option, email, proof_path, status, created_at, reviewed_at, email_sent_at, email_error, rejection_reason, rejection_email_sent_at, rejection_email_error, activated_at, merch_items, merch_size, merch_order, merch_proof_path, size_fee_proof_path";

const merchItemsFor = (reg) =>
    reg.merch_items ||
    (reg.registration_option === "merch_only"
        ? reg.merch_size
            ? ["shirt"]
            : []
        : ["shirt", "lanyard"]);

const merchLabel = (items) =>
    items
        .map((item) => item[0].toUpperCase() + item.slice(1))
        .join(" + ");

const merchSummary = (reg) => {
    const items = merchItemsFor(reg);
    if (reg.registration_option !== "merch_only") return "";
    if (Array.isArray(reg.merch_order))
        return `${merchOrderSummary(reg.merch_order)} · ₱${merchOrderTotal(reg.merch_order)}`;
    return items.length
        ? `${merchLabel(items)} · ₱${merchTotal(items, reg.merch_size)}`
        : "No merch selected";
};
// Supabase returns at most 1000 rows per request, so read in pages.
async function fetchAll(build) {
    const size = 1000;
    let from = 0;
    let all = [];
    for (;;) {
        const { data, error } = await build().range(from, from + size - 1);
        if (error) throw error;
        all = all.concat(data);
        if (data.length < size) return all;
        from += size;
    }
}

const upsert = (rows, row) =>
    rows.some((x) => x.id === row.id)
        ? rows.map((x) => (x.id === row.id ? { ...x, ...row } : x))
        : [...rows, row];

function StatusBadge({ status }) {
    if (status === "approved")
        return (
            <span className="badge solid">
                <BadgeCheck size={14} aria-hidden="true" />
                Approved
            </span>
        );
    if (status === "rejected")
        return (
            <span className="badge outline">
                <X size={14} aria-hidden="true" />
                Rejected
            </span>
        );
    return (
        <span className="badge">
            <Clock size={14} aria-hidden="true" />
            Pending
        </span>
    );
}

function Review({ reg, onClose, onChanged }) {
    const [url, setUrl] = useState("");
    const [imgState, setImgState] = useState("loading"); // loading | ready | error
    const [merchUrl, setMerchUrl] = useState("");
    const [merchState, setMerchState] = useState(
        reg.merch_proof_path ? "loading" : "none",
    ); // none | loading | ready | error
    const [sizeFeeUrl, setSizeFeeUrl] = useState("");
    const [sizeFeeState, setSizeFeeState] = useState(
        reg.size_fee_proof_path ? "loading" : "none",
    );
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [result, setResult] = useState(null);
    const [confirmReject, setConfirmReject] = useState(false);
    const [rejectionReason, setRejectionReason] = useState(
        reg.rejection_reason || "",
    );
    const [status, setStatus] = useState(reg.status);
    const [rejectionEmailSentAt, setRejectionEmailSentAt] = useState(
        reg.rejection_email_sent_at,
    );
    const [rejectionEmailError, setRejectionEmailError] = useState(
        reg.rejection_email_error,
    );
    const [copied, setCopied] = useState(false);

    // the proof bucket is private: ask for a short-lived link only when a review is opened
    useEffect(() => {
        let cancelled = false;
        setImgState("loading");
        supabase.storage
            .from(BUCKET)
            .createSignedUrl(reg.proof_path, 600)
            .then(({ data, error: err }) => {
                if (cancelled) return;
                if (err || !data?.signedUrl) setImgState("error");
                else {
                    setUrl(data.signedUrl);
                    setImgState("ready");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [reg.proof_path]);

    // the shirt receipt is a separate picture
    useEffect(() => {
        if (!reg.merch_proof_path) {
            setMerchState("none");
            return undefined;
        }
        let cancelled = false;
        setMerchState("loading");
        supabase.storage
            .from(BUCKET)
            .createSignedUrl(reg.merch_proof_path, 600)
            .then(({ data, error: err }) => {
                if (cancelled) return;
                if (err || !data?.signedUrl) setMerchState("error");
                else {
                    setMerchUrl(data.signedUrl);
                    setMerchState("ready");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [reg.merch_proof_path]);

    useEffect(() => {
        if (!reg.size_fee_proof_path) {
            setSizeFeeState("none");
            return undefined;
        }
        let cancelled = false;
        setSizeFeeState("loading");
        supabase.storage
            .from(BUCKET)
            .createSignedUrl(reg.size_fee_proof_path, 600)
            .then(({ data, error: err }) => {
                if (cancelled) return;
                if (err || !data?.signedUrl) setSizeFeeState("error");
                else {
                    setSizeFeeUrl(data.signedUrl);
                    setSizeFeeState("ready");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [reg.size_fee_proof_path]);

    const run = async (action) => {
        setBusy(action);
        setError("");
        try {
            const res = await callApi("registrations", {
                action,
                id: reg.id,
                ...(action === "reject"
                    ? { reason: rejectionReason.trim() }
                    : {}),
            });
            if (action === "reject") {
                const sentAt = res.emailed
                    ? new Date().toISOString()
                    : null;
                onChanged({
                    id: reg.id,
                    status: "rejected",
                    reviewed_at: new Date().toISOString(),
                    rejection_reason: rejectionReason.trim(),
                    rejection_email_sent_at: sentAt,
                    rejection_email_error: res.emailed ? null : res.reason,
                });
                setStatus("rejected");
                setRejectionEmailSentAt(sentAt);
                setRejectionEmailError(res.emailed ? null : res.reason);
                setConfirmReject(false);
                setResult({ ...res, action });
            } else if (action === "resend_rejection") {
                const sentAt = res.emailed
                    ? new Date().toISOString()
                    : null;
                onChanged({
                    id: reg.id,
                    rejection_email_sent_at: sentAt,
                    rejection_email_error: res.emailed ? null : res.reason,
                });
                setRejectionEmailSentAt(sentAt);
                setRejectionEmailError(res.emailed ? null : res.reason);
                setResult({ ...res, action });
            } else if (action === "approve") {
                onChanged({
                    id: reg.id,
                    status: "approved",
                    reviewed_at: new Date().toISOString(),
                    email_sent_at: res.emailed
                        ? new Date().toISOString()
                        : null,
                    email_error: res.emailed ? null : res.reason,
                });
                setStatus("approved");
                setResult(res);
            } else {
                onChanged({
                    id: reg.id,
                    email_sent_at: res.emailed
                        ? new Date().toISOString()
                        : reg.email_sent_at,
                    email_error: res.emailed ? null : res.reason,
                });
                setResult(res);
            }
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy("");
        }
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(result.link);
            setCopied(true);
        } catch {
            /* clipboard blocked */
        }
    };

    const approved = status === "approved";
    const pending = status === "pending";
    const rejected = status === "rejected";

    const actions =
        pending ? (
            <>
                {confirmReject ? (
                    <>
                        <button
                            type="button"
                            onClick={() => setConfirmReject(false)}
                            disabled={!!busy}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="warn"
                            onClick={() => run("reject")}
                            disabled={!!busy || !rejectionReason.trim()}
                        >
                            {busy === "reject" ? (
                                <LoaderCircle
                                    size={18}
                                    className="spin"
                                    aria-hidden="true"
                                />
                            ) : (
                                <Mail size={18} aria-hidden="true" />
                            )}
                            Reject & email participant
                        </button>
                    </>
                ) : (
                    <button
                        type="button"
                        onClick={() => setConfirmReject(true)}
                        disabled={!!busy}
                    >
                        <X size={18} aria-hidden="true" />
                        Reject
                    </button>
                )}
                {!confirmReject && (
                    <button
                        type="button"
                        className="primary ok"
                        onClick={() => run("approve")}
                        disabled={!!busy || imgState === "loading"}
                    >
                        {busy === "approve" ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <Check size={18} aria-hidden="true" />
                        )}
                        Approve and email
                    </button>
                )}
            </>
        ) : (
            <>
                {approved && !reg.activated_at && (
                    <button
                        type="button"
                        onClick={() => run("resend")}
                        disabled={!!busy}
                    >
                        {busy === "resend" ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <Mail size={18} aria-hidden="true" />
                        )}
                        Send email again
                    </button>
                )}
                {rejected && !rejectionEmailSentAt && rejectionReason && (
                    <button
                        type="button"
                        onClick={() => run("resend_rejection")}
                        disabled={!!busy}
                    >
                        {busy === "resend_rejection" ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <Mail size={18} aria-hidden="true" />
                        )}
                        Send rejection email again
                    </button>
                )}
                <button type="button" className="primary" onClick={onClose}>
                    Done
                </button>
            </>
        );

    return (
        <Modal
            open
            onClose={onClose}
            title={reg.full_name}
            busy={!!busy}
            actions={actions}
        >
            <div className="review">
                <dl className="kv">
                    <div>
                        <dt>Status</dt>
                        <dd>
                            <StatusBadge status={status} />
                        </dd>
                    </div>
                    <div>
                        <dt>School</dt>
                        <dd>{reg.school}</dd>
                    </div>
                    <div>
                        <dt>Registration option</dt>
                        <dd>
                            {reg.registration_option === "merch_only"
                                ? "Merch Only · Student"
                                : "Registration Fee"}
                        </dd>
                    </div>
                    {reg.registration_option !== "merch_only" && (
                        <div>
                            <dt>Participant</dt>
                            <dd>{reg.participant_type || "Not given"}</dd>
                        </div>
                    )}
                    <div>
                        <dt>Email</dt>
                        <dd>{reg.email}</dd>
                    </div>
                    <div>
                        <dt>Shirt size</dt>
                        <dd>
                            {(Array.isArray(reg.merch_order)
                                ? merchOrderSizeSummary(reg.merch_order)
                                : reg.merch_size) || "No shirt ordered"}
                        </dd>
                    </div>
                    {reg.registration_option === "merch_only" && (
                        <>
                            <div>
                                <dt>Merch order</dt>
                                <dd>
                                    {Array.isArray(reg.merch_order)
                                        ? merchOrderSummary(reg.merch_order) ||
                                          "None"
                                        : merchLabel(merchItemsFor(reg)) ||
                                          "None"}
                                </dd>
                            </div>
                            <div>
                                <dt>Amount due</dt>
                                <dd>
                                    <strong>
                                        ₱
                                        {Array.isArray(reg.merch_order)
                                            ? merchOrderTotal(reg.merch_order)
                                            : merchTotal(
                                                  merchItemsFor(reg),
                                                  reg.merch_size,
                                              )}
                                    </strong>
                                    {reg.merch_size &&
                                        Number.parseInt(
                                            reg.merch_size,
                                            10,
                                        ) >= 3 && (
                                            <span className="muted small-text">
                                                {" "}
                                                (includes ₱100 3XL+ fee)
                                            </span>
                                        )}
                                </dd>
                            </div>
                        </>
                    )}
                    <div>
                        <dt>Sent</dt>
                        <dd>{formatTime(reg.created_at)}</dd>
                    </div>
                    {approved && (
                        <div>
                            <dt>Activation email</dt>
                            <dd>
                                {reg.email_sent_at
                                    ? `Sent ${formatTime(reg.email_sent_at)}`
                                    : "Not sent yet"}
                            </dd>
                        </div>
                    )}
                    {approved && (
                        <div>
                            <dt>Account</dt>
                            <dd>
                                {reg.activated_at
                                    ? `Active since ${formatTime(reg.activated_at)}`
                                    : "Waiting for the person to activate"}
                            </dd>
                        </div>
                    )}
                </dl>

                {confirmReject && pending && (
                    <label className="field-group">
                        <span className="group-label">
                            Message to participant · sent by email
                        </span>
                        <textarea
                            value={rejectionReason}
                            onChange={(e) =>
                                setRejectionReason(e.target.value)
                            }
                            rows={5}
                            maxLength={2000}
                            placeholder="Explain why this registration was not approved and what they can do next."
                            disabled={!!busy}
                            required
                        />
                        <span className="muted small-text">
                            {rejectionReason.length}/2000 characters · sent to{" "}
                            {reg.email}
                        </span>
                    </label>
                )}
                {rejected && rejectionReason && (
                    <div className="field-group">
                        <span className="group-label">
                            Rejection message
                        </span>
                        <p className="rejection-message">{rejectionReason}</p>
                        {rejectionEmailSentAt ? (
                            <span className="muted small-text">
                                Email sent{" "}
                                {formatTime(rejectionEmailSentAt)}
                            </span>
                        ) : (
                            <span className="muted small-text">
                                Email not sent
                            </span>
                        )}
                    </div>
                )}

                <div className="proof">
                    {imgState === "loading" && (
                        <span className="muted">
                            <LoaderCircle
                                size={20}
                                className="spin"
                                aria-hidden="true"
                            />{" "}
                            Loading proof
                        </span>
                    )}
                    {imgState === "error" && (
                        <span className="muted">
                            <ImageOff size={20} aria-hidden="true" /> The proof
                            could not be loaded
                        </span>
                    )}
                    {imgState === "ready" && (
                        <>
                            <b>
                                {reg.registration_option === "merch_only"
                                    ? "Merch-only payment proof"
                                    : "Registration-fee payment proof"}
                            </b>
                            <img
                                src={url}
                                alt={`Proof of payment from ${reg.full_name}`}
                                onError={() => setImgState("error")}
                            />
                            <a
                                className="proof-open"
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                            >
                                <ExternalLink size={14} aria-hidden="true" />
                                Open full size
                            </a>
                        </>
                    )}
                </div>

                {reg.merch_proof_path && (
                    <div className="proof-block">
                        <b>Proof of payment: shirt</b>
                        <div className="proof">
                            {merchState === "loading" && (
                                <span className="muted">
                                    <LoaderCircle
                                        size={20}
                                        className="spin"
                                        aria-hidden="true"
                                    />{" "}
                                    Loading shirt proof
                                </span>
                            )}
                            {merchState === "error" && (
                                <span className="muted">
                                    <ImageOff size={20} aria-hidden="true" />{" "}
                                    The shirt proof could not be loaded
                                </span>
                            )}
                            {merchState === "ready" && (
                                <>
                                    <img
                                        src={merchUrl}
                                        alt={`Proof of payment for the shirt from ${reg.full_name}`}
                                    />
                                    <a
                                        className="proof-open"
                                        href={merchUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        <ExternalLink
                                            size={14}
                                            aria-hidden="true"
                                        />
                                        Open full size
                                    </a>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {reg.size_fee_proof_path && (
                    <div className="proof-block">
                        <b>Proof of payment: 3XL+ size fee (₱100)</b>
                        <div className="proof">
                            {sizeFeeState === "loading" && (
                                <span className="muted">
                                    <LoaderCircle
                                        size={20}
                                        className="spin"
                                        aria-hidden="true"
                                    />{" "}
                                    Loading size-fee proof
                                </span>
                            )}
                            {sizeFeeState === "error" && (
                                <span className="muted">
                                    <ImageOff size={20} aria-hidden="true" />{" "}
                                    The size-fee proof could not be loaded
                                </span>
                            )}
                            {sizeFeeState === "ready" && (
                                <>
                                    <img
                                        src={sizeFeeUrl}
                                        alt={`Proof of the 3XL+ size fee payment from ${reg.full_name}`}
                                    />
                                    <a
                                        className="proof-open"
                                        href={sizeFeeUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        <ExternalLink
                                            size={14}
                                            aria-hidden="true"
                                        />
                                        Open full size
                                    </a>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {approved && reg.email_error && !result && (
                    <Notice kind="error">
                        Email problem: {reg.email_error}
                    </Notice>
                )}
                {result?.emailed && (
                    <Notice kind="ok">
                        {result.action === "reject" ||
                        result.action === "resend_rejection"
                            ? `Rejection email sent to ${reg.email}.`
                            : `Email sent to ${reg.email}.`}
                    </Notice>
                )}
                {result && !result.emailed && (
                    <Notice kind="error">
                        {result.action === "reject" ||
                        result.action === "resend_rejection"
                            ? `Registration was rejected, but the email could not be sent (${result.reason}).`
                            : `The email could not be sent (${result.reason}).`}
                        {result.link &&
                            " Copy the activation link below and send it to the participant yourself."}
                    </Notice>
                )}
                {result?.trackingError && (
                    <Notice kind="error">
                        The email was sent, but its delivery status could not
                        be saved: {result.trackingError}
                    </Notice>
                )}
                {rejected && rejectionEmailError && !result && (
                    <Notice kind="error">
                        Rejection email problem: {rejectionEmailError}
                    </Notice>
                )}
                {result?.link && (
                    <button type="button" className="copy-btn" onClick={copy}>
                        <Copy size={16} aria-hidden="true" />
                        {copied ? "Copied" : "Copy activation link"}
                    </button>
                )}
                {error && <Notice kind="error">{error}</Notice>}
                {confirmReject && !error && (
                    <p className="warn-text">
                        This will reject the registration and email your
                        message. The person can register again.
                    </p>
                )}
            </div>
        </Modal>
    );
}

export default function Approvals() {
    // cached: the last list shows instantly, then refreshes in the background
    const [rows, setRows] = useCachedState("approvals:rows", []);
    const [loaded, setLoaded] = useState(rows.length > 0);
    const [filter, setFilter] = useState("pending");
    const [q, setQ] = useState("");
    const [openId, setOpenId] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            const data = await fetchAll(() =>
                supabase
                    .from("registrations")
                    .select(COLUMNS)
                    .order("created_at"),
            );
            // the fresh list replaces the cached one, so deleted registrations are dropped too
            setRows(data);
            setError("");
        } catch (e) {
            setError(e.message || "Could not load registrations");
        } finally {
            setLoaded(true);
        }
    }, []);

    useEffect(() => {
        const ch = supabase
            .channel("registrations-live")
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "registrations" },
                (p) => {
                    if (p.eventType === "DELETE")
                        setRows((prev) =>
                            prev.filter((x) => x.id !== p.old.id),
                        );
                    else setRows((prev) => upsert(prev, p.new));
                },
            )
            .subscribe((status) => {
                // load on first connect and again after any reconnect, to catch missed changes
                if (status === "SUBSCRIBED") load();
                if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
                    setError(
                        "Live updates disconnected. Refresh the page to reconnect.",
                    );
            });
        return () => supabase.removeChannel(ch);
    }, [load]);

    const counts = useMemo(() => {
        const c = { pending: 0, approved: 0, rejected: 0 };
        rows.forEach((r) => {
            c[r.status] += 1;
        });
        return c;
    }, [rows]);

    const list = useMemo(() => {
        const s = q.trim().toLowerCase();
        const filtered = rows.filter(
            (r) =>
                r.status === filter &&
                (!s ||
                    `${r.full_name} ${r.school} ${r.email}`
                        .toLowerCase()
                        .includes(s)),
        );
        // oldest first for pending (first come, first reviewed), newest first for the rest
        return filtered.sort((a, b) =>
            filter === "pending"
                ? a.created_at.localeCompare(b.created_at)
                : b.created_at.localeCompare(a.created_at),
        );
    }, [rows, filter, q]);

    const { visible, remaining, more } = usePaging(list, `${filter}|${q}`);
    const open = rows.find((r) => r.id === openId);
    const patch = (change) => setRows((prev) => upsert(prev, change));

    const options = [
        { value: "pending", label: `Pending ${counts.pending}` },
        { value: "approved", label: `Approved ${counts.approved}` },
        { value: "rejected", label: `Rejected ${counts.rejected}` },
    ];

    return (
        <div className="page narrow-wide">
            <h1>Approvals</h1>
            <p className="muted">
                Check each proof of payment. Approving creates the account and
                emails the participant a link to activate it.
            </p>

            {error && <Notice kind="error">{error}</Notice>}

            <div className="seg tabs" role="group" aria-label="Status">
                {options.map((o) => (
                    <button
                        key={o.value}
                        type="button"
                        className={filter === o.value ? "on" : ""}
                        aria-pressed={filter === o.value}
                        onClick={() => setFilter(o.value)}
                    >
                        {o.label}
                    </button>
                ))}
            </div>

            <div className="toolbar">
                <SearchInput
                    value={q}
                    onChange={setQ}
                    placeholder="Search name, school, email"
                />
            </div>

            {!loaded && <p className="muted center pad">Loading…</p>}

            {loaded && list.length === 0 && (
                <div className="empty-state">
                    {filter === "pending" ? (
                        <BadgeCheck size={22} aria-hidden="true" />
                    ) : (
                        <CircleAlert size={22} aria-hidden="true" />
                    )}
                    <p>
                        {filter === "pending"
                            ? "Nothing is waiting for review."
                            : "Nothing here yet."}
                    </p>
                </div>
            )}

            <ul className="reg-list">
                {visible.map((r) => (
                    <li key={r.id}>
                        <button
                            type="button"
                            className="reg-row"
                            onClick={() => setOpenId(r.id)}
                        >
                            <span className="reg-main">
                                <b>{r.full_name}</b>
                                <span className="muted">
                                    {[
                                        r.school,
                                        r.registration_option === "merch_only"
                                            ? "Merch Only · Student"
                                            : r.participant_type,
                                    ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </span>{" "}
                                {r.registration_option === "merch_only" && (
                                    <span className="muted small-text">
                                        {merchSummary(r)}
                                    </span>
                                )}{" "}
                                <span className="muted small-text">
                                    {r.email} · {formatTime(r.created_at)}
                                </span>
                            </span>
                            {r.status === "approved" && !r.email_sent_at && (
                                <span className="badge outline">No email</span>
                            )}
                            {r.status === "rejected" &&
                                r.rejection_reason &&
                                !r.rejection_email_sent_at && (
                                    <span className="badge outline">
                                        Rejection email not sent
                                    </span>
                                )}
                            <ChevronRight
                                size={18}
                                aria-hidden="true"
                                className="reg-go"
                            />
                        </button>
                    </li>
                ))}
            </ul>
            <MoreButton remaining={remaining} onClick={more} />

            {open && (
                <Review
                    key={open.id}
                    reg={open}
                    onClose={() => setOpenId(null)}
                    onChanged={patch}
                />
            )}
        </div>
    );
}
