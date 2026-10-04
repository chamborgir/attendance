import { useMemo, useState } from "react";
import { supabase } from "../supabase";
import { SortTh, useSort } from "../lib/table.jsx";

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
            'The volunteer service is not available. Locally, run "vercel dev" instead of "npm run dev".',
        );
    if (!res.ok) throw new Error(json.error || "Request failed");
    return json;
}

const GETTERS = { name: (v) => v.full_name, email: (v) => v.email };

export default function AdminVolunteers({ volunteers }) {
    const [form, setForm] = useState({
        full_name: "",
        email: "",
        password: "",
    });
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null); // { ok, text }
    const { sort, toggle, sortRows } = useSort("name");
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
                ok: true,
                text: `${form.full_name} was added. Share the email and password with them so they can sign in.`,
            });
            setForm({ full_name: "", email: "", password: "" });
        } catch (err) {
            setMsg({ ok: false, text: err.message });
        }
        setBusy(false);
    };

    const remove = async (v) => {
        if (
            !window.confirm(
                `Remove ${v.full_name}? Their account will be deleted and they will no longer be able to scan.`,
            )
        )
            return;
        setMsg(null);
        try {
            await callApi({ action: "delete", id: v.id });
            setMsg({ ok: true, text: `${v.full_name} was removed.` });
        } catch (err) {
            setMsg({ ok: false, text: err.message });
        }
    };

    return (
        <section className="vol">
            <div>
                <h2>Add a volunteer</h2>
                <p className="muted">
                    Volunteers sign in on the same page and are taken to the
                    scanner.
                </p>
                <form onSubmit={add}>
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
                        {busy ? "Adding…" : "Add volunteer"}
                    </button>
                </form>
                {msg && <p className="notice">{msg.text}</p>}
            </div>

            <div>
                <h2>Volunteers ({volunteers.length})</h2>
                <div className="scroll">
                    <table>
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
                                    <td>{v.full_name}</td>
                                    <td className="muted">{v.email}</td>
                                    <td className="tick">
                                        <button onClick={() => remove(v)}>
                                            Remove
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {rows.length === 0 && (
                                <tr>
                                    <td colSpan={3} className="muted">
                                        No volunteers yet. Add one to start
                                        scanning with more than one phone.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </section>
    );
}
