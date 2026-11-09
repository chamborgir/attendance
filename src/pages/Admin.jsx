import { useCallback, useEffect, useMemo, useState } from "react";
import {
    ClipboardList,
    ScanLine,
    UserCheck,
    UserCog,
    Users,
} from "lucide-react";
import { supabase } from "../supabase";
import { DEFAULT_FILTERS } from "../lib/table.jsx";
import { Notice } from "../lib/ui.jsx";
import { useCachedState } from "../lib/cache.js";
import AdminAttendees from "./AdminAttendees.jsx";
import AdminLog from "./AdminLog.jsx";
import AdminVolunteers from "./AdminVolunteers.jsx";

const TABS = [
    { id: "attendees", label: "Attendees", Icon: Users },
    { id: "log", label: "Attendance", Icon: ClipboardList },
    { id: "volunteers", label: "Volunteers", Icon: UserCog },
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
    // cached: the last data shows instantly, then refreshes in the background
    const [accounts, setAccounts] = useCachedState("admin:accounts", []); // participants and volunteers
    const [logs, setLogs] = useCachedState("admin:logs", []);
    const [filters, setFilters] = useState(DEFAULT_FILTERS);
    const [live, setLive] = useState(false);
    const [error, setError] = useState("");
    const [exportError, setExportError] = useState("");

    const load = useCallback(async () => {
        try {
            const [profiles, lg, registrations] = await Promise.all([
                fetchAll(() =>
                    supabase
                        .from("profiles")
                        .select(
                            "id, participant_no, full_name, school, participant_type, email, role, is_paid",
                        )
                        .in("role", ["participant", "staff"])
                        .order("id"),
                ),
                fetchAll(() =>
                    supabase.from("attendance_logs").select("*").order("id"),
                ),
                fetchAll(() =>
                    supabase
                        .from("registrations")
                        .select("user_id, email, registration_option, created_at")
                        .order("created_at", { ascending: false }),
                ),
            ]);
            const registrationByUser = new Map();
            const registrationByEmail = new Map();
            registrations.forEach((registration) => {
                if (
                    registration.user_id &&
                    !registrationByUser.has(registration.user_id)
                ) {
                    registrationByUser.set(
                        registration.user_id,
                        registration.registration_option,
                    );
                }
                const email = registration.email?.toLowerCase();
                if (email && !registrationByEmail.has(email)) {
                    registrationByEmail.set(
                        email,
                        registration.registration_option,
                    );
                }
            });
            const acc = profiles.map((profile) => ({
                ...profile,
                merch_only:
                    (registrationByUser.get(profile.id) ??
                        registrationByEmail.get(profile.email?.toLowerCase())) ===
                    "merch_only",
            }));
            setAccounts(acc);
            // the fresh list replaces the cached one, so rows deleted since are dropped too
            setLogs(lg);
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
                (p) =>
                    setAccounts((prev) =>
                        upsert(prev, {
                            ...p.new,
                            merch_only:
                                prev.find((x) => x.id === p.new.id)
                                    ?.merch_only ?? false,
                        }),
                    ),
            )
            .on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "profiles" },
                (p) =>
                    setAccounts((prev) =>
                        upsert(prev, {
                            ...p.new,
                            merch_only:
                                prev.find((x) => x.id === p.new.id)
                                    ?.merch_only ?? false,
                        }),
                    ),
            )
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "registrations" },
                () => load(),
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
        <div className="page wide">
            <div className="head">
                <h1>Dashboard</h1>
                <span className="live">
                    <span className={"dot" + (live ? " on" : "")} />
                    {live ? "Live" : "Connecting"}
                </span>
            </div>

            <div className="stats">
                <div className="stat">
                    <Users size={18} aria-hidden="true" />
                    <b>{people.length}</b>
                    <span>Participants</span>
                </div>
                <div className="stat">
                    <UserCheck size={18} aria-hidden="true" />
                    <b>{volunteers.length}</b>
                    <span>Volunteers</span>
                </div>
                <div className="stat">
                    <ScanLine size={18} aria-hidden="true" />
                    <b>{logs.length}</b>
                    <span>Scans</span>
                </div>
            </div>

            {error && <Notice kind="error">{error}</Notice>}

            <div className="seg tabs" role="tablist">
                {TABS.map(({ id, label, Icon }) => (
                    <button
                        key={id}
                        role="tab"
                        aria-selected={tab === id}
                        className={tab === id ? "on" : ""}
                        onClick={() => setTab(id)}
                    >
                        <Icon size={16} aria-hidden="true" />
                        {label}
                    </button>
                ))}
            </div>

            {exportError && <Notice kind="error">{exportError}</Notice>}

            <div hidden={tab !== "attendees"}>
                <AdminAttendees
                    people={people}
                    logs={logs}
                    filters={filters}
                    setFilters={setFilters}
                    onTogglePaid={togglePaid}
                    onDeleted={(id) => {
                        setAccounts((prev) => prev.filter((x) => x.id !== id));
                        setLogs((prev) =>
                            prev.filter((l) => l.participant_id !== id),
                        );
                    }}
                    onExportError={setExportError}
                />
            </div>
            {tab === "log" && (
                <AdminLog
                    logs={logs}
                    byId={byId}
                    filters={filters}
                    setFilters={setFilters}
                />
            )}
            {tab === "volunteers" && (
                <AdminVolunteers
                    volunteers={volunteers}
                    onRemoved={(id) =>
                        setAccounts((prev) => prev.filter((x) => x.id !== id))
                    }
                />
            )}
        </div>
    );
}
