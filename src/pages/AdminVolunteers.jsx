import { useMemo, useState } from "react";
import { LoaderCircle, Trash2, UserPlus } from "lucide-react";
import { supabase } from "../supabase";
import { SortSelect, SortTh, useSort } from "../lib/table.jsx";
import { ConfirmDialog, Notice } from "../lib/ui.jsx";

async function callApi(payload) {
    const {
        data: { session },
    } = await supabase.auth.getSession();
    const res = await fetch("/api/volunteers", {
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
            "The volunteer service could not be reached. Check that SUPABASE_SERVICE_ROLE_KEY is set (in .env locally, or in Vercel) and restart the dev server.",
        );
    if (!res.ok) throw new Error(json.error || "Request failed");
    return json;
}

const GETTERS = { name: (v) => v.full_name, email: (v) => v.email };
const COLUMNS = [
    { id: "name", label: "name" },
    { id: "email", label: "email" },
];

export default function AdminVolunteers({ volunteers, onRemoved }) {
    const [form, setForm] = useState({
        full_name: "",
        email: "",
        password: "",
    });
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null); // { kind, text }
    const [target, setTarget] = useState(null); // volunteer waiting for remove confirmation
    const [removing, setRemoving] = useState(false);
    const { sort, setSort, toggle, sortRows } = useSort("name");
    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

    const rows = useMemo(
        () => sortRows(volunteers, GETTERS),
        [volunteers, sort],
    ); // eslint-disable-line react-hooks/exhaustive-deps

    const add = async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
            await callApi({ action: "create", ...form });
            setMsg({
                kind: "ok",
                text: `${form.full_name} was added. Share the email and password with them so they can sign in.`,
            });
            setForm({ full_name: "", email: "", password: "" });
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        setBusy(false);
    };

    const confirmRemove = async () => {
        setRemoving(true);
        setMsg(null);
        try {
            await callApi({ action: "delete", id: target.id });
            onRemoved?.(target.id);
            setMsg({ kind: "ok", text: `${target.full_name} was removed.` });
        } catch (err) {
            setMsg({ kind: "error", text: err.message });
        }
        setRemoving(false);
        setTarget(null);
    };

    return (
        <section className="vol">
            <div>
                <h2>Add a volunteer</h2>
                <p className="muted">
                    Volunteers sign in on the same page and go straight to the
                    scanner.
                </p>
                <form className="card" onSubmit={add}>
                    <label>
                        Full name
                        <input
                            required
                            value={form.full_name}
                            onChange={set("full_name")}
                        />
                    </label>
                    <label>
                        Email
                        <input
                            required
                            type="email"
                            value={form.email}
                            onChange={set("email")}
                        />
                    </label>
                    <label>
                        Password
                        <input
                            required
                            type="text"
                            minLength={6}
                            value={form.password}
                            onChange={set("password")}
                            autoComplete="off"
                        />
                    </label>
                    <button className="primary" disabled={busy}>
                        {busy ? (
                            <LoaderCircle
                                size={18}
                                className="spin"
                                aria-hidden="true"
                            />
                        ) : (
                            <UserPlus size={18} aria-hidden="true" />
                        )}
                        {busy ? "Adding" : "Add volunteer"}
                    </button>
                </form>
                {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
            </div>

            <div>
                <h2>Volunteers ({volunteers.length})</h2>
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
                                        No volunteers yet. Add one to scan with
                                        more than one phone.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <ConfirmDialog
                open={!!target}
                title="Remove volunteer?"
                confirmLabel="Remove"
                icon={Trash2}
                busy={removing}
                onConfirm={confirmRemove}
                onCancel={() => setTarget(null)}
            >
                {target && (
                    <>
                        This deletes {target.full_name}'s account (
                        {target.email}). They will no longer be able to sign in
                        or scan. Scans they already recorded stay in the log.
                    </>
                )}
            </ConfirmDialog>
        </section>
    );
}
