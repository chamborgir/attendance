import { useEffect, useMemo, useState } from "react";
import {
    BadgeCheck,
    CircleDashed,
    FileSpreadsheet,
    ImageOff,
    LoaderCircle,
    Trash2,
} from "lucide-react";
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
import { FilterPanel, Modal, Notice, SearchInput } from "../lib/ui.jsx";
import { callApi } from "../lib/api.js";
import { supabase } from "../supabase";
import { BUCKET } from "../lib/register.js";
import { exportParticipantsXlsx } from "../lib/exportParticipants.js";

const GETTERS = {
    no: (p) => p.participant_no,
    name: (p) => p.full_name,
    school: (p) => p.school,
    category: (p) => p.category ?? "",
    type: (p) => p.participant_type ?? "",
    email: (p) => p.email,
    paid: (p) => Number(p.is_paid),
};

// one proof picture, loaded from a short-lived link
function Proof({ title, url, state }) {
    return (
        <div className="proof-block">
            <b>{title}</b>
            <div className="proof">
                {state === "loading" && (
                    <span className="muted">
                        <LoaderCircle
                            size={20}
                            className="spin"
                            aria-hidden="true"
                        />{" "}
                        Loading
                    </span>
                )}
                {state === "none" && (
                    <span className="muted">
                        <ImageOff size={20} aria-hidden="true" /> Nothing sent
                    </span>
                )}
                {state === "error" && (
                    <span className="muted">
                        <ImageOff size={20} aria-hidden="true" /> Could not be
                        loaded
                    </span>
                )}
                {state === "ready" && (
                    <a href={url} target="_blank" rel="noreferrer">
                        <img src={url} alt={title} />
                    </a>
                )}
            </div>
        </div>
    );
}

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
    onDeleted,
}) {
    const [q, setQ] = useState("");
    const [show, setShow] = useState("all"); // all | recorded | missing
    const [cat, setCat] = useState("all"); // all | RMW | RQS
    const [kind, setKind] = useState("all"); // all | Student | Coach
    const [openId, setOpenId] = useState(null); // participant shown in the details modal
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState("");
    const [exporting, setExporting] = useState("");
    const [details, setDetails] = useState(null); // registration of the open participant
    const [proofs, setProofs] = useState({
        reg: { state: "loading" },
        merch: { state: "loading" },
    });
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

    const open = people.find((p) => p.id === openId);
    const closeModal = () => {
        setOpenId(null);
        setConfirmDelete(false);
        setDeleteError("");
    };
    const remove = async () => {
        setDeleting(true);
        setDeleteError("");
        try {
            await callApi("participants", { action: "delete", id: open.id });
            onDeleted?.(open.id);
            closeModal();
        } catch (e) {
            setDeleteError(e.message || "Could not delete this participant.");
        } finally {
            setDeleting(false);
        }
    };

    // exports the people the current search and filters show, with every detail and the proof pictures,
    // and the attendance records (matching the day / session / time in-out filters) on a second sheet
    const exportExcel = async () => {
        setExporting("Starting");
        setExportError("");
        try {
            await exportParticipantsXlsx({
                people: rows,
                logs: logs.filter((l) => logMatches(l, filters)),
                byId: new Map(people.map((x) => [x.id, x])),
                onProgress: setExporting,
            });
        } catch (err) {
            setExportError(
                err?.message || "The Excel file could not be created.",
            );
        } finally {
            setExporting("");
        }
    };

    // when a participant is opened, load their registration and the two proof pictures
    useEffect(() => {
        if (!openId) return undefined;
        let cancelled = false;
        setDetails(null);
        setProofs({ reg: { state: "loading" }, merch: { state: "loading" } });
        (async () => {
            const { data: reg } = await supabase
                .from("registrations")
                .select("proof_path, merch_size, merch_proof_path, created_at")
                .eq("user_id", openId)
                .maybeSingle();
            if (cancelled) return;
            setDetails(reg || {});
            const sign = async (path) => {
                if (!path) return { state: "none" };
                const { data, error } = await supabase.storage
                    .from(BUCKET)
                    .createSignedUrl(path, 600);
                return error || !data?.signedUrl
                    ? { state: "error" }
                    : { state: "ready", url: data.signedUrl };
            };
            const [a, b] = await Promise.all([
                sign(reg?.proof_path),
                sign(reg?.merch_proof_path),
            ]);
            if (!cancelled) setProofs({ reg: a, merch: b });
        })();
        return () => {
            cancelled = true;
        };
    }, [openId]);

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
                    disabled={!!exporting}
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
                    {exporting ? `${exporting}…` : "Export Excel"}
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
                                    <button
                                        type="button"
                                        className="link-btn"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenId(p.id);
                                        }}
                                    >
                                        {p.full_name}
                                    </button>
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
                                    <button
                                        type="button"
                                        className={
                                            "small paid-btn" +
                                            (p.is_paid ? " on" : "")
                                        }
                                        onClick={() => setOpenId(p.id)}
                                        aria-label={`Details and payment: ${p.full_name}`}
                                    >
                                        {p.is_paid ? (
                                            <BadgeCheck
                                                size={16}
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <CircleDashed
                                                size={16}
                                                aria-hidden="true"
                                            />
                                        )}
                                        {p.is_paid ? "Paid" : "Unpaid"}
                                    </button>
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

            {open && (
                <Modal
                    open
                    onClose={closeModal}
                    title={
                        <span className="modal-title">
                            <span>{open.full_name}</span>
                            <label className="paid-inline">
                                <input
                                    type="checkbox"
                                    checked={open.is_paid}
                                    onChange={(e) =>
                                        onTogglePaid(open.id, e.target.checked)
                                    }
                                />
                                Paid
                            </label>
                        </span>
                    }
                    busy={deleting}
                    actions={
                        <>
                            {confirmDelete ? (
                                <button
                                    type="button"
                                    className="danger"
                                    onClick={remove}
                                    disabled={deleting}
                                >
                                    {deleting ? (
                                        <LoaderCircle
                                            size={18}
                                            className="spin"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Trash2 size={18} aria-hidden="true" />
                                    )}
                                    Yes, delete
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setConfirmDelete(true)}
                                >
                                    <Trash2 size={18} aria-hidden="true" />
                                    Delete
                                </button>
                            )}
                            <button
                                type="button"
                                className="primary"
                                onClick={closeModal}
                                disabled={deleting}
                            >
                                Done
                            </button>
                        </>
                    }
                >
                    <div className="wide-modal" />
                    <dl className="kv">
                        <div>
                            <dt>Number</dt>
                            <dd>{open.participant_no}</dd>
                        </div>
                        <div>
                            <dt>School</dt>
                            <dd>{open.school}</dd>
                        </div>
                        <div>
                            <dt>Quizzer type</dt>
                            <dd>{open.category || "Not given"}</dd>
                        </div>
                        <div>
                            <dt>Participant</dt>
                            <dd>{open.participant_type || "Not given"}</dd>
                        </div>
                        <div>
                            <dt>Email</dt>
                            <dd>{open.email}</dd>
                        </div>
                        <div>
                            <dt>Shirt size</dt>
                            <dd>
                                {details === null
                                    ? "Loading…"
                                    : details.merch_size || "No shirt ordered"}
                            </dd>
                        </div>
                        <div>
                            <dt>Scans</dt>
                            <dd>
                                {
                                    logs.filter(
                                        (l) => l.participant_id === open.id,
                                    ).length
                                }
                            </dd>
                        </div>
                    </dl>

                    <div className="proofs-grid">
                        <Proof
                            title="Proof of payment: registration"
                            url={proofs.reg.url}
                            state={proofs.reg.state}
                        />
                        <Proof
                            title="Proof of payment: shirt"
                            url={proofs.merch.url}
                            state={proofs.merch.state}
                        />
                    </div>
                    {confirmDelete && !deleteError && (
                        <p className="danger-text">
                            This permanently deletes the account and all of this
                            person's scans. They can register again later. It
                            cannot be undone.
                        </p>
                    )}
                    {deleteError && <Notice kind="error">{deleteError}</Notice>}
                </Modal>
            )}
        </section>
    );
}
