import { useMemo, useState } from "react";
import { FilterBar, SortTh, logMatches, useSort } from "../lib/table.jsx";

const GETTERS = {
    no: (p) => p.participant_no,
    name: (p) => p.full_name,
    school: (p) => p.school,
    email: (p) => p.email,
    paid: (p) => Number(p.is_paid),
};

export default function AdminAttendees({
    people,
    logs,
    filters,
    setFilters,
    onTogglePaid,
}) {
    const [q, setQ] = useState("");
    const [show, setShow] = useState("all"); // all | recorded | missing
    const { sort, toggle, sortRows } = useSort("no");

    // participants who have at least one scan matching the day / session / time in-out filters
    const matchedIds = useMemo(
        () =>
            new Set(
                logs
                    .filter((l) => logMatches(l, filters))
                    .map((l) => l.participant_id),
            ),
        [logs, filters],
    );

    const rows = useMemo(() => {
        const s = q.trim().toLowerCase();
        const filtered = people.filter((p) => {
            if (show === "recorded" && !matchedIds.has(p.id)) return false;
            if (show === "missing" && matchedIds.has(p.id)) return false;
            if (!s) return true;
            return `${p.participant_no} ${p.full_name} ${p.school} ${p.email}`
                .toLowerCase()
                .includes(s);
        });
        return sortRows(filtered, GETTERS);
    }, [people, q, show, matchedIds, sort]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <section>
            <input
                className="search"
                placeholder="Search by number, name, school or email"
                value={q}
                onChange={(e) => setQ(e.target.value)}
            />

            <FilterBar filters={filters} setFilters={setFilters}>
                <select
                    value={show}
                    onChange={(e) => setShow(e.target.value)}
                    aria-label="Attendance status"
                >
                    <option value="all">Everyone</option>
                    <option value="recorded">Has a matching scan</option>
                    <option value="missing">No matching scan</option>
                </select>
            </FilterBar>

            <p className="muted count">
                Showing {rows.length} of {people.length}
            </p>

            <div className="scroll">
                <table>
                    <thead>
                        <tr>
                            <SortTh id="no" sort={sort} toggle={toggle}>
                                No.
                            </SortTh>
                            <SortTh id="name" sort={sort} toggle={toggle}>
                                Name
                            </SortTh>
                            <SortTh id="school" sort={sort} toggle={toggle}>
                                School
                            </SortTh>
                            <SortTh id="email" sort={sort} toggle={toggle}>
                                Email
                            </SortTh>
                            <SortTh
                                id="paid"
                                sort={sort}
                                toggle={toggle}
                                className="tick"
                            >
                                Paid
                            </SortTh>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((p) => (
                            <tr key={p.id}>
                                <td>
                                    <b>{p.participant_no}</b>
                                </td>
                                <td>{p.full_name}</td>
                                <td>{p.school}</td>
                                <td className="muted">{p.email}</td>
                                <td className="tick">
                                    <input
                                        type="checkbox"
                                        checked={p.is_paid}
                                        onChange={(e) =>
                                            onTogglePaid(p.id, e.target.checked)
                                        }
                                        aria-label={`Paid: ${p.full_name}`}
                                    />
                                </td>
                            </tr>
                        ))}
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={5} className="muted">
                                    No attendees match these filters.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
