import { useMemo, useState } from "react";
import { FileSpreadsheet, LoaderCircle } from "lucide-react";
import {
    ChevCell,
    DEFAULT_FILTERS,
    FilterBar,
    MoreButton,
    SortSelect,
    SortTh,
    downloadXlsx,
    logMatches,
    useExpandable,
    usePaging,
    useSort,
} from "../lib/table.jsx";
import { FilterPanel, Notice, SearchInput } from "../lib/ui.jsx";

const GETTERS = {
    no: (p) => p.participant_no,
    name: (p) => p.full_name,
    school: (p) => p.school,
    category: (p) => p.category ?? "",
    type: (p) => p.participant_type ?? "",
    email: (p) => p.email,
    paid: (p) => Number(p.is_paid),
};

const SHEET_COLUMNS = [
    { header: "Participant no.", width: 16 },
    { header: "Name", width: 28 },
    { header: "School", width: 36 },
    { header: "Quizzer type", width: 14 },
    { header: "Participant", width: 14 },
    { header: "Email", width: 32 },
    { header: "Paid", width: 8 },
    { header: "Matching scans", width: 16 },
];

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
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState("");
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

    // how many scans each person has under the current day / session / time in-out filters
    const scanCounts = useMemo(() => {
        const m = new Map();
        logs.forEach((l) => {
            if (logMatches(l, filters))
                m.set(l.participant_id, (m.get(l.participant_id) || 0) + 1);
        });
        return m;
    }, [logs, filters]);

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

    // exports exactly what the current search, filters and sorting show (not only the first 100)
    const exportExcel = async () => {
        setExporting(true);
        setExportError("");
        try {
            const today = new Date().toISOString().slice(0, 10);
            await downloadXlsx(
                `attendees-${today}.xlsx`,
                "Attendees",
                SHEET_COLUMNS,
                rows.map((p) => [
                    p.participant_no ?? "",
                    p.full_name ?? "",
                    p.school ?? "",
                    p.category ?? "",
                    p.participant_type ?? "",
                    p.email ?? "",
                    p.is_paid ? "Yes" : "No",
                    scanCounts.get(p.id) || 0,
                ]),
            );
        } catch (err) {
            setExportError(
                err?.message || "The Excel file could not be created.",
            );
        } finally {
            setExporting(false);
        }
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

            <div className="meta">
                <p className="muted count">
                    Showing {rows.length} of {people.length}
                </p>
                <button
                    className="small"
                    onClick={exportExcel}
                    disabled={exporting}
                >
                    {exporting ? (
                        <LoaderCircle
                            size={16}
                            className="spin"
                            aria-hidden="true"
                        />
                    ) : (
                        <FileSpreadsheet size={16} aria-hidden="true" />
                    )}
                    Export Excel
                </button>
            </div>

            {exportError && <Notice kind="error">{exportError}</Notice>}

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
