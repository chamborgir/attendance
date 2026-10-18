import { useMemo, useState } from "react";
import {
    ChevCell,
    DEFAULT_FILTERS,
    FilterBar,
    MoreButton,
    SortSelect,
    SortTh,
    logMatches,
    useExpandable,
    usePaging,
    useSort,
} from "../lib/table.jsx";
import { FilterPanel, SearchInput } from "../lib/ui.jsx";

const GETTERS = {
    no: (p) => p.participant_no,
    name: (p) => p.full_name,
    school: (p) => p.school,
    category: (p) => p.category ?? "",
    type: (p) => p.participant_type ?? "",
    email: (p) => p.email,
    paid: (p) => Number(p.is_paid),
};

const COLUMNS = [
    { id: "no", label: "number" },
    { id: "name", label: "name" },
    { id: "school", label: "school" },
    { id: "category", label: "RMW or RQS" },
    { id: "type", label: "student or coach" },
    { id: "email", label: "email" },
    { id: "paid", label: "paid" },
];

export default function AdminAttendees({
    people,
    logs,
    filters,
    setFilters,
    onTogglePaid,
}) {
    const [q, setQ] = useState("");
    const [show, setShow] = useState("all"); // all | recorded | missing
    const [cat, setCat] = useState("all"); // all | RMW | RQS
    const [kind, setKind] = useState("all"); // all | Student | Coach
    const { sort, setSort, toggle, sortRows } = useSort("no");
    const { rowProps } = useExpandable();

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
            if (cat !== "all" && p.category !== cat) return false;
            if (kind !== "all" && p.participant_type !== kind) return false;
            if (!s) return true;
            return `${p.participant_no} ${p.full_name} ${p.school} ${p.category} ${p.participant_type} ${p.email}`
                .toLowerCase()
                .includes(s);
        });
        return sortRows(filtered, GETTERS);
    }, [people, q, show, cat, kind, matchedIds, sort]); // eslint-disable-line react-hooks/exhaustive-deps

    const { visible, remaining, more } = usePaging(
        rows,
        `${q}|${show}|${cat}|${kind}|${filters.day}|${filters.session}|${filters.action}|${sort.key}|${sort.dir}`,
    );

    const activeCount =
        ["day", "session", "action"].filter((k) => filters[k] !== "all")
            .length +
        (show !== "all" ? 1 : 0) +
        (cat !== "all" ? 1 : 0) +
        (kind !== "all" ? 1 : 0);
    const reset = () => {
        setFilters(DEFAULT_FILTERS);
        setShow("all");
        setCat("all");
        setKind("all");
    };

    return (
        <section>
            <div className="toolbar">
                <SearchInput
                    value={q}
                    onChange={setQ}
                    placeholder="Search name, school, RMW, RQS, email"
                />
                <FilterPanel activeCount={activeCount} onReset={reset}>
                    <FilterBar filters={filters} setFilters={setFilters}>
                        <select
                            value={show}
                            onChange={(e) => setShow(e.target.value)}
                            aria-label="Attendance status"
                        >
                            <option value="all">Everyone</option>
                            <option value="recorded">
                                Has a matching scan
                            </option>
                            <option value="missing">No matching scan</option>
                        </select>
                        <select
                            value={cat}
                            onChange={(e) => setCat(e.target.value)}
                            aria-label="Quizzer type"
                        >
                            <option value="all">All quizzer types</option>
                            <option value="RMW">RMW only</option>
                            <option value="RQS">RQS only</option>
                            <option value="RMW & RQS">RMW & RQS only</option>
                            <option value="None">None quizzer only</option>
                        </select>
                        <select
                            value={kind}
                            onChange={(e) => setKind(e.target.value)}
                            aria-label="Participant"
                        >
                            <option value="all">All participants</option>
                            <option value="Coach">Coaches only</option>
                            <option value="Quizzer">Quizzers only</option>
                            <option value="Student">Students only</option>
                        </select>
                    </FilterBar>
                    <SortSelect
                        columns={COLUMNS}
                        sort={sort}
                        setSort={setSort}
                    />
                </FilterPanel>
            </div>

            <p className="muted count">
                Showing {rows.length} of {people.length}
            </p>

            <div className="scroll">
                <table className="table-cards">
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
                            <SortTh id="category" sort={sort} toggle={toggle}>
                                Quizzer
                            </SortTh>
                            <SortTh id="type" sort={sort} toggle={toggle}>
                                Participant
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
                        {visible.map((p) => (
                            <tr key={p.id} {...rowProps(p.id)}>
                                <td data-label="No." className="pri">
                                    <b>{p.participant_no}</b>
                                </td>
                                <td data-label="Name" className="pri pri-name">
                                    {p.full_name}
                                </td>
                                <td data-label="School" className="more first">
                                    {p.school}
                                </td>
                                <td data-label="RMW/RQS" className="more">
                                    {p.category || ""}
                                </td>
                                <td data-label="Student/Coach" className="more">
                                    {p.participant_type || ""}
                                </td>
                                <td data-label="Email" className="more muted">
                                    {p.email}
                                </td>
                                <td
                                    data-label="Paid"
                                    className="tick pri pri-paid"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <input
                                        type="checkbox"
                                        checked={p.is_paid}
                                        onChange={(e) =>
                                            onTogglePaid(p.id, e.target.checked)
                                        }
                                        aria-label={`Paid: ${p.full_name}`}
                                    />
                                </td>
                                <ChevCell />
                            </tr>
                        ))}
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={7} className="empty">
                                    No attendees match these filters.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
            <MoreButton remaining={remaining} onClick={more} />
        </section>
    );
}
