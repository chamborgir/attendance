import {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import {
    BadgeCheck,
    CircleDashed,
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
import { AdminExportContext } from "../lib/adminExport.jsx";
import { merchOrderSizeSummary, merchOrderSummary } from "../lib/merch.js";

const GETTERS = {
    no: (p) => (p.merch_only ? "N/A" : p.participant_no),
    name: (p) => p.full_name,
    school: (p) => p.school,
    type: (p) => (p.merch_only ? "Merch Only" : p.participant_type ?? ""),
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
    { id: "type", label: "delegate or volunteer" },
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
    onExportError,
}) {
    const [q, setQ] = useState("");
    const [show, setShow] = useState("all"); // all | recorded | missing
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
        sizeFee: { state: "loading" },
    });
    const registerExport = useContext(AdminExportContext);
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
            if (kind === "merch_only" && !p.merch_only) return false;
            if (
                kind !== "all" &&
                kind !== "merch_only" &&
                p.participant_type !== kind
            )
                return false;
            if (!s) return true;
            return `${p.participant_no || "Merch Only"} ${p.full_name} ${p.school} ${p.merch_only ? "Merch Only Student" : p.participant_type} ${p.email}`
                .toLowerCase()
                .includes(s);
        });
        return sortRows(filtered, GETTERS);
    }, [people, q, show, kind, matchedIds, sort]); // eslint-disable-line react-hooks/exhaustive-deps

    const { visible, remaining, more } = usePaging(
        rows,
        `${q}|${show}|${kind}|${filters.day}|${filters.session}|${filters.action}|${sort.key}|${sort.dir}`,
    );

    const activeCount =
        ["day", "session", "action"].filter((k) => filters[k] !== "all")
            .length +
        (show !== "all" ? 1 : 0) +
        (kind !== "all" ? 1 : 0);
    const reset = () => {
        setFilters(DEFAULT_FILTERS);
        setShow("all");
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
    const exportExcel = useCallback(async () => {
        setExporting("Starting");
        onExportError("");
        try {
            await exportParticipantsXlsx({
                people: rows,
                logs: logs.filter((l) => logMatches(l, filters)),
                byId: new Map(people.map((x) => [x.id, x])),
                onProgress: setExporting,
            });
        } catch (err) {
            onExportError(
                err?.message || "The Excel file could not be created.",
            );
        } finally {
            setExporting("");
        }
    }, [rows, logs, filters, people, onExportError]);

    useEffect(() => {
        registerExport({ onExport: exportExcel, exporting: !!exporting });
        return () => registerExport(null);
    }, [registerExport, exportExcel, exporting]);

    // when a participant is opened, load their registration and payment proofs
    useEffect(() => {
        if (!openId) return undefined;
        let cancelled = false;
        setDetails(null);
        setProofs({
            reg: { state: "loading" },
            merch: { state: "loading" },
            sizeFee: { state: "loading" },
        });
        (async () => {
            const { data: reg } = await supabase
                .from("registrations")
                .select("proof_path, merch_items, merch_size, merch_order, merch_proof_path, size_fee_proof_path, registration_option, created_at")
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
            const [a, b, c] = await Promise.all([
                sign(reg?.proof_path),
                sign(reg?.merch_proof_path),
                sign(reg?.size_fee_proof_path),
            ]);
            if (!cancelled) setProofs({ reg: a, merch: b, sizeFee: c });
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
                    placeholder="Search name, school, email"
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
                            value={kind}
                            onChange={(e) => setKind(e.target.value)}
                            aria-label="Participant"
                        >
                            <option value="all">All attendees</option>
                            <option value="Delegate">Delegates only</option>
                            <option value="Volunteer">Volunteers only</option>
                            <option value="merch_only">Merch only</option>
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
            </div>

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
                                    <b>
                                        {p.merch_only
                                            ? "N/A"
                                            : p.participant_no || "—"}
                                    </b>
                                </td>
                                <td data-label="Name" className="pri pri-name">
                                    {p.full_name}
                                </td>
                                <td data-label="School" className="more first">
                                    {p.school}
                                </td>
                                <td data-label="Participant" className="more">
                                    {p.merch_only
                                        ? "Student · Merch Only"
                                        : p.participant_type || ""}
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
                                <td colSpan={6} className="empty">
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
                            <span className="pd-name">
                                {open.full_name}
                                <small>
                                    {open.participant_no || "Merch Only"}
                                </small>
                            </span>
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
                    <div className="review pd">
                        <dl className="kv">
                            <div>
                                <dt>Number</dt>
                                <dd>
                                    {open.merch_only
                                        ? "N/A"
                                        : open.participant_no || "Not assigned"}
                                </dd>
                            </div>
                            <div>
                                <dt>Participant</dt>
                                <dd>
                                    {open.merch_only
                                        ? "Student · Merch Only"
                                        : open.participant_type || "Not given"}
                                </dd>
                            </div>
                            <div>
                                <dt>School</dt>
                                <dd>{open.school || "Not given"}</dd>
                            </div>
                            <div>
                                <dt>Email</dt>
                                <dd>{open.email}</dd>
                            </div>
                            <div>
                                <dt>Merch order</dt>
                                <dd>
                                    {details === null
                                        ? "…"
                                        : Array.isArray(details.merch_order)
                                          ? merchOrderSummary(
                                                details.merch_order,
                                            ) || "No merch selected"
                                          : (details.merch_items ||
                                              (details.registration_option ===
                                              "merch_only"
                                                  ? details.merch_size
                                                      ? ["shirt"]
                                                      : []
                                                  : ["shirt", "lanyard"])
                                          )
                                              .map(
                                                  (item) =>
                                                      item[0].toUpperCase() +
                                                      item.slice(1),
                                              )
                                              .join(", ") || "No merch selected"}
                                </dd>
                            </div>
                            <div>
                                <dt>Shirt size</dt>
                                <dd>
                                    {details === null
                                        ? "…"
                                        : (Array.isArray(details.merch_order)
                                              ? merchOrderSizeSummary(
                                                    details.merch_order,
                                                )
                                              : details.merch_size) ||
                                          "No shirt ordered"}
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
                                title={
                                    details?.registration_option ===
                                    "merch_only"
                                        ? "Proof of payment: merch only"
                                        : "Proof of payment: registration fee"
                                }
                                url={proofs.reg.url}
                                state={proofs.reg.state}
                            />
                            {details?.registration_option !== "merch_only" &&
                                details?.merch_proof_path && (
                                    <Proof
                                        title="Proof of payment: shirt"
                                        url={proofs.merch.url}
                                        state={proofs.merch.state}
                                    />
                                )}
                            {details?.size_fee_proof_path && (
                                <Proof
                                    title="Proof of payment: 3XL+ size fee (₱100)"
                                    url={proofs.sizeFee.url}
                                    state={proofs.sizeFee.state}
                                />
                            )}
                        </div>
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
