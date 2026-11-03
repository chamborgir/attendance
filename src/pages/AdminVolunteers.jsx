import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    Check,
    Copy,
    LinkIcon,
    LoaderCircle,
    Trash2,
    UserCheck,
    X,
} from "lucide-react";
import { supabase } from "../supabase";
import { SortSelect, SortTh, useSort } from "../lib/table.jsx";
import { ConfirmDialog, Notice } from "../lib/ui.jsx";
import { useCachedState } from "../lib/cache.js";

async function callApi(endpoint, payload) {
    const {
        data: { session },
    } = await supabase.auth.getSession();
    const res = await fetch(endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (!json)
        throw new Error(
            "The server could not be reached. Check that SUPABASE_SERVICE_ROLE_KEY is set and restart the dev server.",
        );
    if (!res.ok) throw new Error(json.error || "Request failed");
    return json;
}

const INVITES = "/api/volunteer-invites";

// Native <dialog> modal: Esc and backdrop click close it.
function Sheet({ open, title, onClose, children }) {
    const ref = useRef(null);
    useEffect(() => {
        const d = ref.current;
        if (!d) return;
        if (open && !d.open) d.showModal();
        if (!open && d.open) d.close();
    }, [open]);
    return (
        <dialog
            ref={ref}
            className="dialog dialog-wide"
            aria-labelledby="sheet-title"
            onCancel={(e) => {
                e.preventDefault();
                onClose();
            }}
            onClick={(e) => {
                if (e.target === ref.current) onClose();
            }}
        >
            {open && (
                <div className="dialog-body">
                    <h2 id="sheet-title">{title}</h2>
                    {children}
                    <div className="dialog-actions">
                        <button type="button" onClick={onClose}>
                            Close
                        </button>
                    </div>
                </div>
            )}
        </dialog>
    );
}
const GETTERS = { name: (v) => v.full_name, email: (v) => v.email };
const COLUMNS = [
    { id: "name", label: "name" },
    { id: "email", label: "email" },
];
const when = (d) =>
    new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function AdminVolunteers({ volunteers, onRemoved }) {
    const [opts, setOpts] = useState({ days: "7", max_uses: "1" });
    const [making, setMaking] = useState(false);
    const [link, setLink] = useState("");
    const [copied, setCopied] = useState(false);
    const [msg, setMsg] = useState(null); // { kind, text }
    const [requests, setRequests] = useCachedState("volunteers:requests", []);
    const [invites, setInvites] = useCachedState("volunteers:invites", []);
    const [working, setWorking] = useState(null);
    const [rejecting, setRejecting] = useState(null);
    const [showApprovals, setShowApprovals] = useState(false);
    const [target, setTarget] = useState(null); // volunteer waiting for remove confirmation
    const [removing, setRemoving] = useState(false);
    const { sort, setSort, toggle, sortRows } = useSort("name");

    const rows = useMemo(
        () => sortRows(volunteers, GETTERS),
        [volunteers, sort],
    ); // eslint-disable-line react-hooks/exhaustive-deps

    const load = useCallback(async () => {
        const [r, i] = await Promise.all([
            supabase
                .from("volunteer_requests")
                .select("*")
                .eq("status", "pending")
                .order("created_at", { ascending: false }),
            supabase
                .from("volunteer_invites")
                .select("*")
                .is("revoked_at", null)
                .gt("expires_at", new Date().toISOString())
                .order("created_at", { ascending: false })
                .limit(50),
        ]);
        if (r.error || i.error) {
            setMsg({
                kind: "error",
                text: "Could not load invitations. Run supabase/volunteer_invites.sql in Supabase first.",
            });
            return;
        }
        setRequests(r.data);
        setInvites(i.data.filter((x) => x.uses < x.max_uses));
    }, []);

    useEffect(() => {
        load();
        const ch = supabase
            .channel("volunteer-requests-tab")
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "volunteer_requests" },
                load,
            )
            .subscribe();
        return () => {
            supabase.removeChannel(ch);
        };
    }, [load]);

    const copyText = async (text) => {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            return false;
        }
    };

    const makeLink = async () => {
        setMaking(true);
        setMsg(null);
        setCopied(false);
        try {
            const out = await callApi(INVITES, { action: "create", ...opts });
            setLink(out.link);
            if (await copyText(out.link)) setCopied(true);
            else
                setMsg({
                    kind: "info",
                    text: "Link created. Copy it from the box below.",
                });
            load();
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        setMaking(false);
    };

    const copyAgain = async () => {
        setCopied(await copyText(link));
    };

    const revoke = async (i) => {
        try {
            await callApi(INVITES, { action: "revoke", id: i.id });
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        load();
    };

    const decide = async (r, action) => {
        setWorking(r.id);
        setMsg(null);
        try {
            const out = await callApi(INVITES, { action, id: r.id });
            setMsg({
                kind: "ok",
                text:
                    action === "approve"
                        ? `${r.full_name} is now a volunteer.${out.emailed ? " They were emailed." : " The email could not be sent, tell them they can sign in now."}`
                        : `${r.full_name} was rejected and the account removed.`,
            });
            if (action === "approve") onRemoved?.();
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        setWorking(null);
        setRejecting(null);
        load();
    };

    const confirmRemove = async () => {
        setRemoving(true);
        setMsg(null);
        try {
            await callApi("/api/volunteers", {
                action: "delete",
                id: target.id,
            });
            setMsg({ kind: "ok", text: `${target.full_name} was removed.` });
            onRemoved?.();
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        setRemoving(false);
        setTarget(null);
    };

    return (
        <section className="vol">
            <div>
                <h2>Invite a volunteer</h2>
                <p className="muted">
                    Copy an invitation link and send it to the volunteer. They
                    enter their own name, email and password, then you approve
                    them below.
                </p>
                <div className="card invite">
                    <div className="opt-row">
                        <label>
                            Link works for
                            <select
                                value={opts.days}
                                onChange={(e) =>
                                    setOpts({ ...opts, days: e.target.value })
                                }
                            >
                                <option value="1">1 day</option>
                                <option value="3">3 days</option>
                                <option value="7">7 days</option>
                                <option value="30">30 days</option>
                            </select>
                        </label>
                        <label>
                            People who can use it
                            <select
                                value={opts.max_uses}
                                onChange={(e) =>
                                    setOpts({
                                        ...opts,
                                        max_uses: e.target.value,
                                    })
                                }
                            >
                                <option value="1">1 person</option>
                                <option value="5">Up to 5</option>
                                <option value="20">Up to 20</option>
                            </select>
                        </label>
                    </div>
                    <button
                        className="primary"
                        onClick={makeLink}
                        disabled={making}
                    >
                        {making ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <LinkIcon size={18} aria-hidden="true" />
                        )}
                        Copy invitation link
                    </button>
                    {link && (
                        <div className="link-box">
                            <div className="link-row">
                                <input
                                    readOnly
                                    value={link}
                                    onFocus={(e) => e.target.select()}
                                    aria-label="Invitation link"
                                />
                                <button type="button" onClick={copyAgain}>
                                    {copied ? (
                                        <Check size={16} aria-hidden="true" />
                                    ) : (
                                        <Copy size={16} aria-hidden="true" />
                                    )}
                                    {copied ? "Copied" : "Copy"}
                                </button>
                            </div>
                            <p className="muted">
                                Shown only now. Send it to the volunteer before
                                leaving this page.
                            </p>
                        </div>
                    )}
                </div>
                {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
            </div>

            <div>
                <h2>Volunteers ({volunteers.length})</h2>
                <div className="toolbar">
                    <button
                        type="button"
                        onClick={() => setShowApprovals(true)}
                    >
                        <UserCheck size={16} aria-hidden="true" />
                        Volunteer approvals
                        {requests.length > 0 ? ` (${requests.length})` : ""}
                    </button>
                </div>

                {invites.length > 0 && (
                    <>
                        <h2>Active links ({invites.length})</h2>
                        <div className="scroll">
                            <table className="table-cards">
                                <thead>
                                    <tr>
                                        <th>Used</th>
                                        <th>Expires</th>
                                        <th className="tick">
                                            <span className="sr">Revoke</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {invites.map((i) => (
                                        <tr key={i.id}>
                                            <td data-label="Used">
                                                {i.uses} / {i.max_uses}
                                            </td>
                                            <td
                                                data-label="Expires"
                                                className="muted"
                                            >
                                                {when(i.expires_at)}
                                            </td>
                                            <td className="tick">
                                                <button
                                                    className="small"
                                                    onClick={() => revoke(i)}
                                                >
                                                    <Trash2
                                                        size={16}
                                                        aria-hidden="true"
                                                    />
                                                    Revoke
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                <div className="toolbar">
                    <SortSelect
                        columns={COLUMNS}
                        sort={sort}
                        setSort={setSort}
                    />
                </div>
                <div className="scroll">
                    <table className="table-cards">
                        <thead>
                            <tr>
                                <SortTh id="name" sort={sort} toggle={toggle}>
                                    Name
                                </SortTh>
                                <SortTh id="email" sort={sort} toggle={toggle}>
                                    Email
                                </SortTh>
                                <th className="tick">
                                    <span className="sr">Remove</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((v) => (
                                <tr key={v.id}>
                                    <td data-label="Name">{v.full_name}</td>
                                    <td data-label="Email" className="muted">
                                        {v.email}
                                    </td>
                                    <td className="tick">
                                        <button
                                            className="small"
                                            onClick={() => setTarget(v)}
                                        >
                                            <Trash2
                                                size={16}
                                                aria-hidden="true"
                                            />
                                            Remove
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {rows.length === 0 && (
                                <tr>
                                    <td colSpan={3} className="empty">
                                        No volunteers yet. Copy an invitation
                                        link to add one.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <Sheet
                open={showApprovals}
                title={`Volunteer approvals (${requests.length})`}
                onClose={() => setShowApprovals(false)}
            >
                {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
                <div className="scroll">
                    <table className="table-cards">
                        <thead>
                            <tr>
                                <th>Name</th>
                                <th>Email</th>
                                <th>Requested</th>
                                <th className="tick">
                                    <span className="sr">Actions</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {requests.map((r) => (
                                <tr key={r.id}>
                                    <td data-label="Name">{r.full_name}</td>
                                    <td data-label="Email" className="muted">
                                        {r.email}
                                    </td>
                                    <td
                                        data-label="Requested"
                                        className="muted"
                                    >
                                        {when(r.created_at)}
                                    </td>
                                    <td className="tick">
                                        <button
                                            className="small primary ok"
                                            disabled={working === r.id}
                                            onClick={() => decide(r, "approve")}
                                        >
                                            {working === r.id ? (
                                                <LoaderCircle
                                                    size={16}
                                                    className="spin"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <Check
                                                    size={16}
                                                    aria-hidden="true"
                                                />
                                            )}
                                            Approve
                                        </button>{" "}
                                        <button
                                            className="small"
                                            disabled={working === r.id}
                                            onClick={() => setRejecting(r)}
                                        >
                                            <X size={16} aria-hidden="true" />
                                            Reject
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {requests.length === 0 && (
                                <tr>
                                    <td colSpan={4} className="empty">
                                        No volunteers are waiting.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </Sheet>

            <ConfirmDialog
                open={!!rejecting}
                title="Reject this volunteer?"
                confirmLabel="Reject"
                icon={X}
                busy={!!working}
                onCancel={() => setRejecting(null)}
                onConfirm={() => decide(rejecting, "reject")}
            >
                {rejecting && (
                    <span className="warn-zone">
                        {`${rejecting.full_name} (${rejecting.email}) will not get an account. Their sign up is removed.`}
                    </span>
                )}
            </ConfirmDialog>

            <ConfirmDialog
                open={!!target}
                title="Remove this volunteer?"
                confirmLabel="Remove"
                icon={Trash2}
                busy={removing}
                onCancel={() => setTarget(null)}
                onConfirm={confirmRemove}
            >
                {target && (
                    <span className="danger-zone">
                        {`${target.full_name}'s account will be deleted and they will no longer be able to scan.`}
                    </span>
                )}
            </ConfirmDialog>
        </section>
    );
}
