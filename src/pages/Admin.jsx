import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { DEFAULT_FILTERS } from "../lib/table.jsx";
import AdminAttendees from "./AdminAttendees.jsx";
import AdminLog from "./AdminLog.jsx";
import AdminVolunteers from "./AdminVolunteers.jsx";

const TABS = [
    { id: "attendees", label: "Attendees" },
    { id: "log", label: "Attendance log" },
    { id: "volunteers", label: "Volunteers" },
];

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

export default function Admin() {
    const [tab, setTab] = useState("attendees");
    const [accounts, setAccounts] = useState([]); // participants and volunteers
    const [logs, setLogs] = useState([]);
    const [filters, setFilters] = useState(DEFAULT_FILTERS);
    const [live, setLive] = useState(false);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            const [acc, lg] = await Promise.all([
                fetchAll(() =>
                    supabase
                        .from("profiles")
                        .select(
                            "id, participant_no, full_name, school, email, role, is_paid",
                        )
                        .in("role", ["participant", "staff"])
                        .order("id"),
                ),
                fetchAll(() =>
                    supabase.from("attendance_logs").select("*").order("id"),
                ),
            ]);
            setAccounts(acc);
            // merge so a scan that arrived while loading is not lost
            setLogs((prev) => {
                const map = new Map(prev.map((l) => [l.id, l]));
                lg.forEach((l) => map.set(l.id, l));
                return [...map.values()];
            });
            setError("");
        } catch (e) {
            setError(e.message || "Could not load data");
        }
    }, []);

    useEffect(() => {
        const ch = supabase
            .channel("admin-live")
            .on(
                "postgres_changes",
                { event: "INSERT", schema: "public", table: "attendance_logs" },
                (p) =>
                    setLogs((prev) =>
                        prev.some((x) => x.id === p.new.id)
                            ? prev
                            : [...prev, p.new],
                    ),
            )
            .on(
                "postgres_changes",
                { event: "INSERT", schema: "public", table: "profiles" },
                (p) => setAccounts((prev) => upsert(prev, p.new)),
            )
            .on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "profiles" },
                (p) => setAccounts((prev) => upsert(prev, p.new)),
            )
            .on(
                "postgres_changes",
                { event: "DELETE", schema: "public", table: "profiles" },
                (p) =>
                    setAccounts((prev) =>
                        prev.filter((x) => x.id !== p.old.id),
                    ),
            )
            .subscribe((status) => {
                setLive(status === "SUBSCRIBED");
                // load on first connect and again after any reconnect, to catch missed changes
                if (status === "SUBSCRIBED") load();
            });
        return () => supabase.removeChannel(ch);
    }, [load]);

    const people = useMemo(
        () => accounts.filter((a) => a.role === "participant"),
        [accounts],
    );
    const volunteers = useMemo(
        () => accounts.filter((a) => a.role === "staff"),
        [accounts],
    );
    const byId = useMemo(
        () => new Map(accounts.map((a) => [a.id, a])),
        [accounts],
    );

    const togglePaid = async (id, value) => {
        const set = (v) =>
            setAccounts((prev) =>
                prev.map((x) => (x.id === id ? { ...x, is_paid: v } : x)),
            );
        set(value);
        const { error: err } = await supabase
            .from("profiles")
            .update({ is_paid: value })
            .eq("id", id);
        if (err) {
            set(!value);
            setError(err.message);
        }
    };

    return (
        <div className="wide pad">
            <div className="head">
                <h1>Dashboard</h1>
                <span className="muted">
                    <span className={"dot" + (live ? " on" : "")} />
                    {live ? "Live" : "Connecting…"}
                </span>
            </div>

            <div className="stats">
                <div>
                    <b>{people.length}</b>
                    <span>Registered</span>
                </div>
                <div>
                    <b>{volunteers.length}</b>
                    <span>Volunteers</span>
                </div>
                <div>
                    <b>{logs.length}</b>
                    <span>Scans logged</span>
                </div>
            </div>

            {error && <p className="notice">{error}</p>}

            <div className="tabs" role="tablist">
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        role="tab"
                        aria-selected={tab === t.id}
                        className={tab === t.id ? "tab active" : "tab"}
                        onClick={() => setTab(t.id)}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {tab === "attendees" && (
                <AdminAttendees
                    people={people}
                    logs={logs}
                    filters={filters}
                    setFilters={setFilters}
                    onTogglePaid={togglePaid}
                />
            )}
            {tab === "log" && (
                <AdminLog
                    logs={logs}
                    byId={byId}
                    filters={filters}
                    setFilters={setFilters}
                />
            )}
            {tab === "volunteers" && (
                <AdminVolunteers volunteers={volunteers} />
            )}
        </div>
    );
}
