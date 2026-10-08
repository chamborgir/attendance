import { useCallback, useEffect, useState } from "react";
import { Check, Inbox as InboxIcon, Mail, X } from "lucide-react";
import { supabase } from "../supabase";
import { callApi } from "../lib/api.js";
import { ConfirmDialog, Notice } from "../lib/ui.jsx";

const when = (iso) =>
    new Date(iso).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });

export default function Inbox() {
    const [requests, setRequests] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [msg, setMsg] = useState(null);
    const [confirm, setConfirm] = useState(null);
    const [working, setWorking] = useState(false);

    const load = useCallback(async () => {
        const { data, error } = await supabase
            .from("password_requests")
            .select(
                "id, email, status, created_at, resolved_at, profiles(full_name, school, participant_no)",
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

    const reject = async (r) => {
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
        load();
    };

    return (
        <div className="page narrow-wide">
            <h1>Password requests</h1>
            <p className="muted">
                Participants who tapped "Forgot password" appear here. Approving
                makes Supabase email them a link to choose a new password.
            </p>

            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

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
                            <span className="muted">{r.email}</span>
                            <span className="muted small-text">
                                Asked {when(r.created_at)}
                            </span>
                        </div>
                        <div className="actions">
                            <button
                                className="primary"
                                onClick={() => setConfirm(r)}
                            >
                                <Mail size={18} aria-hidden="true" />
                                Approve and send
                            </button>
                            <button onClick={() => reject(r)}>
                                <X size={18} aria-hidden="true" />
                                Reject
                            </button>
                        </div>
                    </li>
                ))}
            </ul>

            {history.length > 0 && (
                <>
                    <h2>Earlier</h2>
                    <ul className="history">
                        {history.map((r) => (
                            <li key={r.id}>
                                <span className="grow">
                                    {nameOf(r)}
                                    <small>{r.email}</small>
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
                    <>
                        Supabase will email {confirm.email} a link so{" "}
                        {nameOf(confirm)} can choose a new password. Their
                        current password keeps working until they do.
                    </>
                )}
            </ConfirmDialog>
        </div>
    );
}
