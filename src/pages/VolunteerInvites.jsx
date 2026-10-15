import { useCallback, useEffect, useState } from "react";
import {
    Check,
    Copy,
    LinkIcon,
    LoaderCircle,
    Mail,
    Trash2,
    X,
} from "lucide-react";
import { supabase } from "../supabase";
import { ConfirmDialog, Notice } from "../lib/ui.jsx";

async function callApi(payload) {
    const {
        data: { session },
    } = await supabase.auth.getSession();
    const res = await fetch("/api/volunteer-invites", {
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
            "The server could not be reached. Check SUPABASE_SERVICE_ROLE_KEY and restart the dev server.",
        );
    if (!res.ok) throw new Error(json.error || "Request failed");
    return json;
}

const when = (d) =>
    new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function inviteState(i) {
    if (i.revoked_at) return "Revoked";
    if (new Date(i.expires_at) < new Date()) return "Expired";
    if (i.uses >= i.max_uses) return "Used up";
    return "Active";
}

// Admin page: create invitation links for volunteers and approve the people who used them.
export default function VolunteerInvites() {
    const [requests, setRequests] = useState([]);
    const [invites, setInvites] = useState([]);
    const [form, setForm] = useState({ email: "", days: "7", max_uses: "1" });
    const [busy, setBusy] = useState(false);
    const [working, setWorking] = useState(null); // request id being approved/rejected
    const [created, setCreated] = useState(null); // { link, emailed, reason }
    const [copied, setCopied] = useState(false);
    const [msg, setMsg] = useState(null);
    const [rejecting, setRejecting] = useState(null);
    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

    const load = useCallback(async () => {
        const [r, i] = await Promise.all([
            supabase
                .from("volunteer_requests")
                .select("*")
                .order("created_at", { ascending: false })
                .limit(200),
            supabase
                .from("volunteer_invites")
                .select("*")
                .order("created_at", { ascending: false })
                .limit(100),
        ]);
        if (r.error || i.error) {
            setMsg({
                kind: "error",
                text: "Could not load. Run supabase/volunteer_invites.sql in Supabase first.",
            });
            return;
        }
        setRequests(r.data);
        setInvites(i.data);
    }, []);

    useEffect(() => {
        load();
        const ch = supabase
            .channel("volunteer-requests-page")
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

    const create = async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        setCreated(null);
        try {
            const out = await callApi({ action: "create", ...form });
            setCreated(out);
            setForm({ ...form, email: "" });
            load();
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        setBusy(false);
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(created.link);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setMsg({
                kind: "error",
                text: "Could not copy. Select the link and copy it by hand.",
            });
        }
    };

    const decide = async (r, action) => {
        setWorking(r.id);
        setMsg(null);
        try {
            const out = await callApi({ action, id: r.id });
            setMsg({
                kind: "ok",
                text:
                    action === "approve"
                        ? `${r.full_name} is now a volunteer.${out.emailed ? " They were emailed." : " The email could not be sent, tell them they can sign in now."}`
                        : `${r.full_name} was rejected and the account removed.`,
            });
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        setWorking(null);
        setRejecting(null);
        load();
    };

    const revoke = async (i) => {
        try {
            await callApi({ action: "revoke", id: i.id });
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        load();
    };

    const pending = requests.filter((r) => r.status === "pending");
    const done = requests.filter((r) => r.status !== "pending");

    return (
        <main className="pad wide">
            <h1>Volunteer invitations</h1>
            <p className="muted">
                Create a link, send it to a volunteer, then approve their
                account here.
            </p>
            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

            <h2>Create an invitation link</h2>
            <form className="card" onSubmit={create}>
                <label>
                    Email the link to (optional)
                    <input
                        type="email"
                        value={form.email}
                        onChange={set("email")}
                        placeholder="volunteer@example.com"
                    />
                </label>
                <label>
                    Link works for
                    <select value={form.days} onChange={set("days")}>
                        <option value="1">1 day</option>
                        <option value="3">3 days</option>
                        <option value="7">7 days</option>
                        <option value="30">30 days</option>
                    </select>
                </label>
                <label>
                    People who can use it
                    <select value={form.max_uses} onChange={set("max_uses")}>
                        <option value="1">1 person</option>
                        <option value="5">Up to 5</option>
                        <option value="20">Up to 20</option>
                    </select>
                </label>
                <button className="primary" disabled={busy}>
                    {busy ? (
                        <LoaderCircle
                            size={18}
                            className="spin"
                            aria-hidden="true"
                        />
                    ) : form.email ? (
                        <Mail size={18} aria-hidden="true" />
                    ) : (
                        <LinkIcon size={18} aria-hidden="true" />
                    )}
                    {form.email ? "Create and email link" : "Create link"}
                </button>
            </form>

            {created && (
                <div className="card">
                    <p>
                        <strong>Invitation link</strong>{" "}
                        <span className="muted">
                            (shown only now, copy it before leaving)
                        </span>
                    </p>
                    <input
                        readOnly
                        value={created.link}
                        onFocus={(e) => e.target.select()}
                        aria-label="Invitation link"
                    />
                    <p>
                        <button type="button" onClick={copy}>
                            {copied ? (
                                <Check size={16} aria-hidden="true" />
                            ) : (
                                <Copy size={16} aria-hidden="true" />
                            )}
                            {copied ? "Copied" : "Copy link"}
                        </button>
                    </p>
                    {created.emailed && (
                        <Notice kind="ok">The link was also emailed.</Notice>
                    )}
                    {created.reason && (
                        <Notice kind="error">
                            The email could not be sent ({created.reason}). Send
                            the link yourself.
                        </Notice>
                    )}
                </div>
            )}

            <h2>Waiting for approval ({pending.length})</h2>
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
                        {pending.map((r) => (
                            <tr key={r.id}>
                                <td data-label="Name">{r.full_name}</td>
                                <td data-label="Email" className="muted">
                                    {r.email}
                                </td>
                                <td data-label="Requested" className="muted">
                                    {when(r.created_at)}
                                </td>
                                <td className="tick">
                                    <button
                                        className="small primary"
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
                        {pending.length === 0 && (
                            <tr>
                                <td colSpan={4} className="empty">
                                    No volunteers are waiting.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <h2>Invitation links</h2>
            <div className="scroll">
                <table className="table-cards">
                    <thead>
                        <tr>
                            <th>Status</th>
                            <th>Sent to</th>
                            <th>Used</th>
                            <th>Expires</th>
                            <th className="tick">
                                <span className="sr">Revoke</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {invites.map((i) => {
                            const s = inviteState(i);
                            return (
                                <tr key={i.id}>
                                    <td data-label="Status">{s}</td>
                                    <td data-label="Sent to" className="muted">
                                        {i.sent_to || "Link only"}
                                    </td>
                                    <td data-label="Used" className="muted">
                                        {i.uses} / {i.max_uses}
                                    </td>
                                    <td data-label="Expires" className="muted">
                                        {when(i.expires_at)}
                                    </td>
                                    <td className="tick">
                                        {s === "Active" && (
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
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                        {invites.length === 0 && (
                            <tr>
                                <td colSpan={5} className="empty">
                                    No links yet.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {done.length > 0 && (
                <>
                    <h2>Handled</h2>
                    <div className="scroll">
                        <table className="table-cards">
                            <thead>
                                <tr>
                                    <th>Name</th>
                                    <th>Email</th>
                                    <th>Result</th>
                                </tr>
                            </thead>
                            <tbody>
                                {done.map((r) => (
                                    <tr key={r.id}>
                                        <td data-label="Name">{r.full_name}</td>
                                        <td
                                            data-label="Email"
                                            className="muted"
                                        >
                                            {r.email}
                                        </td>
                                        <td data-label="Result">
                                            {r.status === "approved"
                                                ? "Approved"
                                                : "Rejected"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            <ConfirmDialog
                open={!!rejecting}
                title="Reject this volunteer?"
                confirmLabel="Reject"
                icon={X}
                busy={!!working}
                onCancel={() => setRejecting(null)}
                onConfirm={() => decide(rejecting, "reject")}
            >
                {rejecting &&
                    `${rejecting.full_name} (${rejecting.email}) will not get an account. Their sign up is removed.`}
            </ConfirmDialog>
        </main>
    );
}
