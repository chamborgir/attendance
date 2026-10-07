import { useEffect, useState } from "react";
import {
    ArrowDown,
    ArrowUp,
    ChevronDown,
    ChevronsUpDown,
    LogIn,
    LogOut,
} from "lucide-react";
import { useMediaQuery } from "./ui.jsx";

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

    return { sort, setSort, toggle, sortRows };
}

export function SortTh({ id, sort, toggle, className, children }) {
    const active = sort.key === id;
    const ariaSort = active
        ? sort.dir === "asc"
            ? "ascending"
            : "descending"
        : "none";
    const Icon = !active
        ? ChevronsUpDown
        : sort.dir === "asc"
          ? ArrowUp
          : ArrowDown;
    return (
        <th aria-sort={ariaSort} className={className}>
            <button className="sort" onClick={() => toggle(id)}>
                {children}
                <Icon size={14} aria-hidden="true" />
            </button>
        </th>
    );
}

// Sort control shown inside the filters modal (the table headers sort on desktop, this works everywhere).
export function SortSelect({ columns, sort, setSort }) {
    const Dir = sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
        <div className="sort-mobile">
            <select
                value={sort.key}
                aria-label="Sort by"
                onChange={(e) =>
                    setSort({ key: e.target.value, dir: sort.dir })
                }
            >
                {columns.map((c) => (
                    <option key={c.id} value={c.id}>
                        Sort by {c.label}
                    </option>
                ))}
            </select>
            <button
                type="button"
                className="icon-btn"
                aria-label={
                    sort.dir === "asc"
                        ? "Ascending, switch to descending"
                        : "Descending, switch to ascending"
                }
                onClick={() =>
                    setSort({
                        key: sort.key,
                        dir: sort.dir === "asc" ? "desc" : "asc",
                    })
                }
            >
                <Dir size={18} aria-hidden="true" />
            </button>
        </div>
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
                <option value="all">All sessions</option>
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

/* ---------- show 100 rows at a time ---------- */

export function usePaging(rows, resetKey, step = 100) {
    const [limit, setLimit] = useState(step);
    useEffect(() => {
        setLimit(step);
    }, [resetKey, step]);
    return {
        visible: rows.slice(0, limit),
        remaining: Math.max(0, rows.length - limit),
        more: () => setLimit((l) => l + step),
    };
}

export function MoreButton({ remaining, onClick }) {
    if (!remaining) return null;
    return (
        <button className="btn more" onClick={onClick}>
            Show more ({remaining} left)
        </button>
    );
}

/* ---------- tap a row to expand it (phones only) ---------- */

export function useExpandable() {
    const phone = useMediaQuery("(max-width: 720px)");
    const [open, setOpen] = useState(() => new Set());
    const toggle = (id) =>
        setOpen((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });
    const rowProps = (id) =>
        phone
            ? {
                  className: "rowc" + (open.has(id) ? " open" : ""),
                  onClick: () => toggle(id),
                  onKeyDown: (e) => {
                      if (
                          e.target === e.currentTarget &&
                          (e.key === "Enter" || e.key === " ")
                      ) {
                          e.preventDefault();
                          toggle(id);
                      }
                  },
                  tabIndex: 0,
                  "aria-expanded": open.has(id),
              }
            : {};
    return { rowProps };
}

// the little arrow at the end of a collapsed card (hidden on desktop by CSS)
export function ChevCell() {
    return (
        <td className="chev-cell" aria-hidden="true">
            <ChevronDown size={18} />
        </td>
    );
}

/* ---------- display helpers ---------- */

export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

export function ActionBadge({ action }) {
    const isIn = action === "time_in";
    return (
        <span className="badge">
            {isIn ? <LogIn size={14} /> : <LogOut size={14} />}
            {isIn ? "Time in" : "Time out"}
        </span>
    );
}

export const formatTime = (iso) =>
    new Date(iso).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
    });

export const formatClock = (iso) =>
    new Date(iso).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
    });

// Excel stores dates without a time zone, so shift to local time to show what the person saw.
export const excelDate = (iso) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000);
};

// columns: [{ header, width, numFmt? }], rows: arrays of cell values (strings, numbers, Dates)
export async function downloadXlsx(filename, sheetName, columns, rows) {
    const ExcelJS = (await import("exceljs")).default; // loaded only when someone exports
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(sheetName, {
        views: [{ state: "frozen", ySplit: 1 }],
    });

    ws.columns = columns.map((c) => ({
        header: c.header,
        width: c.width ?? 16,
        style: c.numFmt ? { numFmt: c.numFmt } : {},
    }));
    ws.addRows(rows);

    const head = ws.getRow(1);
    head.font = { bold: true };
    head.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF2F2F2" },
    };
    head.border = { bottom: { style: "thin", color: { argb: "FF000000" } } };
    ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: columns.length },
    };

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
}
