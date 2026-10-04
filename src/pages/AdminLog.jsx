import { useMemo, useState } from "react";
import {
    FilterBar,
    SortTh,
    actionText,
    downloadCsv,
    formatTime,
    logMatches,
    useSort,
} from "../lib/table.jsx";

export default function AdminLog({ logs, byId, filters, setFilters }) {
    const [q, setQ] = useState("");
    const { sort, toggle, sortRows } = useSort("time", "desc");

    const getters = useMemo(
        () => ({
            time: (l) => Date.parse(l.scanned_at),
            no: (l) => byId.get(l.participant_id)?.participant_no ?? "",
            name: (l) => byId.get(l.participant_id)?.full_name ?? "",
            school: (l) => byId.get(l.participant_id)?.school ?? "",
            day: (l) => l.event_day,
            session: (l) => l.session,
            action: (l) => l.action,
        }),
        [byId],
    );

    const rows = useMemo(() => {
        const s = q.trim().toLowerCase();
        const filtered = logs.filter((l) => {
            if (!logMatches(l, filters)) return false;
            if (!s) return true;
            const p = byId.get(l.participant_id);
            return `${p?.participant_no} ${p?.full_name} ${p?.school}`
                .toLowerCase()
                .includes(s);
        });
        return sortRows(filtered, getters);
    }, [logs, byId, q, filters, getters, sort]); // eslint-disable-line react-hooks/exhaustive-deps

    const exportCsv = () =>
        downloadCsv("attendance.csv", [
            [
                "time",
                "participant_no",
                "name",
                "school",
                "day",
                "session",
                "action",
            ],
            ...rows.map((l) => {
                const p = byId.get(l.participant_id) || {};
                return [
                    l.scanned_at,
                    p.participant_no,
                    p.full_name,
                    p.school,
                    l.event_day,
                    l.session,
                    l.action,
                ];
            }),
        ]);

    return (
        <section>
            <input
                className="search"
                placeholder="Search by number, name or school"
                value={q}
                onChange={(e) => setQ(e.target.value)}
            />

            <FilterBar filters={filters} setFilters={setFilters}>
                <button onClick={exportCsv} disabled={!rows.length}>
                    Export CSV
                </button>
            </FilterBar>

            <p className="muted count">
                Showing {rows.length} of {logs.length} records
            </p>

            <div className="scroll">
                <table>
                    <thead>
                        <tr>
                            <SortTh id="time" sort={sort} toggle={toggle}>
                                Time
                            </SortTh>
                            <SortTh id="no" sort={sort} toggle={toggle}>
                                No.
                            </SortTh>
                            <SortTh id="name" sort={sort} toggle={toggle}>
                                Name
                            </SortTh>
                            <SortTh id="school" sort={sort} toggle={toggle}>
                                School
                            </SortTh>
                            <SortTh id="day" sort={sort} toggle={toggle}>
                                Day
                            </SortTh>
                            <SortTh id="session" sort={sort} toggle={toggle}>
                                Session
                            </SortTh>
                            <SortTh id="action" sort={sort} toggle={toggle}>
                                Action
                            </SortTh>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((l) => {
                            const p = byId.get(l.participant_id);
                            return (
                                <tr key={l.id}>
                                    <td className="muted">
                                        {formatTime(l.scanned_at)}
                                    </td>
                                    <td>
                                        <b>{p?.participant_no ?? ""}</b>
                                    </td>
                                    <td>{p?.full_name ?? ""}</td>
                                    <td>{p?.school ?? ""}</td>
                                    <td>{l.event_day}</td>
                                    <td>{l.session}</td>
                                    <td>{actionText(l.action)}</td>
                                </tr>
                            );
                        })}
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={7} className="muted">
                                    No scans match these filters. New scans
                                    appear here instantly.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
