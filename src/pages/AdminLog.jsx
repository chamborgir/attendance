import { useMemo, useState } from "react";
import { FileSpreadsheet, LoaderCircle } from "lucide-react";
import {
    ActionBadge,
    ChevCell,
    DEFAULT_FILTERS,
    FilterBar,
    MoreButton,
    SortSelect,
    SortTh,
    cap,
    downloadXlsx,
    excelDate,
    formatTime,
    logMatches,
    useExpandable,
    usePaging,
    useSort,
} from "../lib/table.jsx";
import { FilterPanel, Notice, SearchInput } from "../lib/ui.jsx";

const COLUMNS = [
    { id: "time", label: "time" },
    { id: "no", label: "number" },
    { id: "name", label: "name" },
    { id: "school", label: "school" },
    { id: "category", label: "RMW or RQS" },
    { id: "day", label: "day" },
    { id: "session", label: "session" },
    { id: "action", label: "time in or out" },
];

const SHEET_COLUMNS = [
    { header: "Time", width: 22, numFmt: "yyyy-mm-dd hh:mm:ss" },
    { header: "Participant no.", width: 16 },
    { header: "Name", width: 28 },
    { header: "School", width: 36 },
    { header: "RMW / RQS", width: 12 },
    { header: "Student / Coach", width: 16 },
    { header: "Day", width: 8 },
    { header: "Session", width: 12 },
    { header: "Action", width: 12 },
];

export default function AdminLog({ logs, byId, filters, setFilters }) {
    const [q, setQ] = useState("");
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState("");
    const { sort, setSort, toggle, sortRows } = useSort("time", "desc");
    const { rowProps } = useExpandable();

    const getters = useMemo(
        () => ({
            time: (l) => Date.parse(l.scanned_at),
            no: (l) => byId.get(l.participant_id)?.participant_no ?? "",
            name: (l) => byId.get(l.participant_id)?.full_name ?? "",
            school: (l) => byId.get(l.participant_id)?.school ?? "",
            category: (l) => byId.get(l.participant_id)?.category ?? "",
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
            return `${p?.participant_no} ${p?.full_name} ${p?.school} ${p?.category} ${p?.participant_type}`
                .toLowerCase()
                .includes(s);
        });
        return sortRows(filtered, getters);
    }, [logs, byId, q, filters, getters, sort]); // eslint-disable-line react-hooks/exhaustive-deps

    const { visible, remaining, more } = usePaging(
        rows,
        `${q}|${filters.day}|${filters.session}|${filters.action}|${sort.key}|${sort.dir}`,
    );

    const activeCount = ["day", "session", "action"].filter(
        (k) => filters[k] !== "all",
    ).length;

    // exports exactly what the current search, filters and sorting show
    const exportExcel = async () => {
        setExporting(true);
        setExportError("");
        try {
            const today = new Date().toISOString().slice(0, 10);
            await downloadXlsx(
                `attendance-${today}.xlsx`,
                "Attendance",
                SHEET_COLUMNS,
                rows.map((l) => {
                    const p = byId.get(l.participant_id) || {};
                    return [
                        excelDate(l.scanned_at),
                        p.participant_no ?? "",
                        p.full_name ?? "",
                        p.school ?? "",
                        p.category ?? "",
                        p.participant_type ?? "",
                        l.event_day,
                        cap(l.session),
                        l.action === "time_in" ? "Time in" : "Time out",
                    ];
                }),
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
                    placeholder="Search name, number, school, RMW, RQS"
                />
                <FilterPanel
                    activeCount={activeCount}
                    onReset={() => setFilters(DEFAULT_FILTERS)}
                >
                    <FilterBar filters={filters} setFilters={setFilters} />
                    <SortSelect
                        columns={COLUMNS}
                        sort={sort}
                        setSort={setSort}
                    />
                </FilterPanel>
            </div>

            <div className="meta">
                <p className="muted count">
                    Showing {rows.length} of {logs.length} records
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
                            <SortTh id="category" sort={sort} toggle={toggle}>
                                RMW/RQS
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
                        {visible.map((l) => {
                            const p = byId.get(l.participant_id);
                            return (
                                <tr key={l.id} {...rowProps(l.id)}>
                                    <td
                                        data-label="Time"
                                        className="more first muted"
                                    >
                                        {formatTime(l.scanned_at)}
                                    </td>
                                    <td data-label="No." className="pri">
                                        <b>{p?.participant_no ?? ""}</b>
                                    </td>
                                    <td
                                        data-label="Name"
                                        className="pri pri-name"
                                    >
                                        {p?.full_name ?? ""}
                                    </td>
                                    <td data-label="School" className="more">
                                        {p?.school ?? ""}
                                    </td>
                                    <td data-label="RMW/RQS" className="more">
                                        {[p?.category, p?.participant_type]
                                            .filter(Boolean)
                                            .join(" ")}
                                    </td>
                                    <td data-label="Day" className="more">
                                        {l.event_day}
                                    </td>
                                    <td data-label="Session" className="more">
                                        {cap(l.session)}
                                    </td>
                                    <td
                                        data-label="Action"
                                        className="pri pri-paid"
                                    >
                                        <ActionBadge action={l.action} />
                                    </td>
                                    <ChevCell />
                                </tr>
                            );
                        })}
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={8} className="empty">
                                    No scans match these filters. New scans
                                    appear here instantly.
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
