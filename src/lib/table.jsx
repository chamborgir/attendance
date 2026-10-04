import { useState } from "react";

/* ---------- sorting ---------- */

export function useSort(key, dir = "asc") {
    const [sort, setSort] = useState({ key, dir });

    const toggle = (k) =>
        setSort((s) =>
            s.key === k
                ? { key: k, dir: s.dir === "asc" ? "desc" : "asc" }
                : { key: k, dir: "asc" },
        );

    // getters: { columnId: (row) => number | string }
    const sortRows = (rows, getters) => {
        const get = getters[sort.key];
        if (!get) return rows;
        const m = sort.dir === "asc" ? 1 : -1;
        return [...rows].sort((a, b) => {
            const x = get(a);
            const y = get(b);
            if (typeof x === "number" && typeof y === "number")
                return (x - y) * m;
            return (
                String(x ?? "").localeCompare(String(y ?? ""), undefined, {
                    numeric: true,
                    sensitivity: "base",
                }) * m
            );
        });
    };

    return { sort, toggle, sortRows };
}

export function SortTh({ id, sort, toggle, className, children }) {
    const active = sort.key === id;
    const ariaSort = active
        ? sort.dir === "asc"
            ? "ascending"
            : "descending"
        : "none";
    return (
        <th aria-sort={ariaSort} className={className}>
            <button className="sort" onClick={() => toggle(id)}>
                {children}
                <span className="arrow">
                    {active ? (sort.dir === "asc" ? "↑" : "↓") : ""}
                </span>
            </button>
        </th>
    );
}

/* ---------- day / session / time in-out filters ---------- */

export const DEFAULT_FILTERS = { day: "all", session: "all", action: "all" };

export function FilterBar({ filters, setFilters, children }) {
    const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
    return (
        <div className="filters">
            <select value={filters.day} onChange={set("day")} aria-label="Day">
                <option value="all">All days</option>
                <option value="1">Day 1</option>
                <option value="2">Day 2</option>
                <option value="3">Day 3</option>
            </select>
            <select
                value={filters.session}
                onChange={set("session")}
                aria-label="Session"
            >
                <option value="all">Morning and afternoon</option>
                <option value="morning">Morning</option>
                <option value="afternoon">Afternoon</option>
            </select>
            <select
                value={filters.action}
                onChange={set("action")}
                aria-label="Time in or time out"
            >
                <option value="all">Time in and out</option>
                <option value="time_in">Time in</option>
                <option value="time_out">Time out</option>
            </select>
            {children}
        </div>
    );
}

export const logMatches = (l, f) =>
    (f.day === "all" || l.event_day === Number(f.day)) &&
    (f.session === "all" || l.session === f.session) &&
    (f.action === "all" || l.action === f.action);

/* ---------- helpers ---------- */

export const actionText = (a) => (a === "time_in" ? "Time in" : "Time out");

export const formatTime = (iso) =>
    new Date(iso).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
    });

export function downloadCsv(filename, rows) {
    // a leading = + - @ can be run as a formula by spreadsheet apps
    const cell = (v) => {
        let s = String(v ?? "");
        if (/^[=+\-@]/.test(s)) s = "'" + s;
        return `"${s.replace(/"/g, '""')}"`;
    };
    const csv = rows.map((r) => r.map(cell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
}
