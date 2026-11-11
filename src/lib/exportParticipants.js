import { supabase } from "../supabase";
import { BUCKET } from "./register.js";
import { cap, excelDate } from "./table.jsx";
import {
    merchOrderSizeSummary,
    merchOrderSummary,
    merchOrderTotal,
    merchTotal,
} from "./merch.js";

// Sheet 1: every detail of each participant, with the proof of payment pictures for the registration and the shirt.
// Sheet 2: the attendance records.
const THUMB = 420; // longest side of the pictures placed in the sheet (keeps the file small)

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

// signed links for private files, 100 at a time
async function signedUrls(paths) {
    const map = new Map();
    for (let i = 0; i < paths.length; i += 100) {
        const chunk = paths.slice(i, i + 100);
        const { data } = await supabase.storage
            .from(BUCKET)
            .createSignedUrls(chunk, 900);
        (data || []).forEach((d) => {
            if (d.signedUrl) map.set(d.path, d.signedUrl);
        });
    }
    return map;
}

// downloads a picture and turns it into a small JPEG (Excel cannot show WebP)
async function thumbnail(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error("download");
    const bmp = await createImageBitmap(await res.blob());
    const k = Math.min(1, THUMB / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.72));
    return { buffer: await blob.arrayBuffer(), w, h };
}

async function pool(items, size, worker) {
    let i = 0;
    await Promise.all(
        Array.from({ length: Math.min(size, items.length) }, async () => {
            while (i < items.length) {
                const n = i;
                i += 1;
                await worker(items[n], n);
            }
        }),
    );
}

export async function exportParticipantsXlsx({
    people,
    logs,
    byId,
    onProgress = () => {},
}) {
    onProgress("Loading registrations");
    const regs = await fetchAll(() =>
        supabase
            .from("registrations")
            .select(
                "user_id, status, created_at, proof_path, merch_items, merch_size, merch_order, merch_proof_path, size_fee_proof_path, registration_option",
            )
            .order("created_at"),
    );
    const regByUser = new Map(
        regs.filter((r) => r.user_id).map((r) => [r.user_id, r]),
    );

    const paths = [];
    people.forEach((p) => {
        const r = regByUser.get(p.id);
        if (r?.proof_path) paths.push(r.proof_path);
        if (r?.merch_proof_path) paths.push(r.merch_proof_path);
        if (r?.size_fee_proof_path) paths.push(r.size_fee_proof_path);
    });
    onProgress("Preparing pictures");
    const urls = await signedUrls(paths);

    const ExcelJS = (await import("exceljs")).default; // loaded only when someone exports
    const wb = new ExcelJS.Workbook();

    // ---- sheet 1: participants
    const ws = wb.addWorksheet("Participants", {
        views: [{ state: "frozen", ySplit: 1 }],
    });
    const cols = [
        ["Participant no.", 16],
        ["Name", 28],
        ["School", 36],
        ["Participant", 14],
        ["Email", 32],
        ["Paid", 8],
        ["Merch items", 20],
        ["Merch total (₱)", 16],
        ["Shirt size", 11],
        ["Registration option", 19],
        ["Registered", 20],
        ["Registration / merch-only payment proof", 35],
        ["Shirt proof of payment", 30],
        ["3XL+ size fee proof of payment", 32],
    ];
    ws.columns = cols.map(([header, width]) => ({ header, width }));
    const IMG_ROW_PT = 118; // row height in points
    const rows = people.map((p) => {
        const r = regByUser.get(p.id);
        return { p, r };
    });
    rows.forEach(({ p, r }) => {
        ws.addRow([
            p.participant_no ?? "",
            p.full_name ?? "",
            p.school ?? "",
            r?.registration_option === "merch_only"
                ? "Student · Merch Only"
                : p.participant_type ?? "",
            p.email ?? "",
            p.is_paid ? "Yes" : "No",
            Array.isArray(r?.merch_order)
                ? merchOrderSummary(r.merch_order)
                : (r?.merch_items ||
                      (r?.registration_option === "merch_only"
                          ? r?.merch_size
                              ? ["shirt"]
                              : []
                          : ["shirt", "lanyard"])
                  )
                      .map((item) => item[0].toUpperCase() + item.slice(1))
                      .join(", "),
            r?.registration_option === "merch_only"
                ? Array.isArray(r.merch_order)
                    ? merchOrderTotal(r.merch_order)
                    : merchTotal(
                          r.merch_items ||
                              (r.merch_size ? ["shirt"] : []),
                          r.merch_size,
                      )
                : "",
            (Array.isArray(r?.merch_order)
                ? merchOrderSizeSummary(r.merch_order)
                : r?.merch_size) ||
                p.merch_size ||
                "",
            r?.registration_option === "merch_only"
                ? "Merch Only"
                : "Registration Fee",
            r?.created_at ? excelDate(r.created_at) : "",
            r?.proof_path ? "" : "None",
            r?.merch_proof_path ? "" : "None",
            r?.size_fee_proof_path ? "" : "None",
        ]);
    });
    ws.getColumn(11).numFmt = "yyyy-mm-dd hh:mm";

    const jobs = [];
    rows.forEach(({ r }, i) => {
        if (r?.proof_path)
            jobs.push({ row: i + 1, col: 11, path: r.proof_path });
        if (r?.merch_proof_path)
            jobs.push({ row: i + 1, col: 12, path: r.merch_proof_path });
        if (r?.size_fee_proof_path)
            jobs.push({ row: i + 1, col: 13, path: r.size_fee_proof_path });
    });
    let done = 0;
    await pool(jobs, 6, async (job) => {
        try {
            const url = urls.get(job.path);
            if (!url) throw new Error("no link");
            const t = await thumbnail(url);
            const id = wb.addImage({ buffer: t.buffer, extension: "jpeg" });
            const width = 190;
            const height = Math.min(150, Math.round((t.h / t.w) * width));
            ws.addImage(id, {
                tl: { col: job.col + 0.05, row: job.row + 0.05 },
                ext: { width, height },
            });
            ws.getRow(job.row + 1).height = IMG_ROW_PT;
        } catch {
            ws.getRow(job.row + 1).getCell(job.col + 1).value =
                "Could not load";
        }
        done += 1;
        onProgress(`Adding pictures ${done} of ${jobs.length}`);
    });

    const head = ws.getRow(1);
    head.font = { bold: true };
    head.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF2F2F2" },
    };
    head.border = { bottom: { style: "thin", color: { argb: "FF000000" } } };
    ws.eachRow((row, n) => {
        if (n > 1) row.alignment = { vertical: "middle", wrapText: false };
    });
    ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: cols.length },
    };

    // ---- sheet 2: attendance records of these participants
    const wl = wb.addWorksheet("Attendance", {
        views: [{ state: "frozen", ySplit: 1 }],
    });
    const logCols = [
        ["Time", 22],
        ["Participant no.", 16],
        ["Name", 28],
        ["School", 36],
        ["Participant", 14],
        ["Day", 8],
        ["Session", 12],
        ["Action", 12],
    ];
    wl.columns = logCols.map(([header, width]) => ({ header, width }));
    wl.getColumn(1).numFmt = "yyyy-mm-dd hh:mm:ss";
    const shown = new Set(people.map((p) => p.id));
    [...logs]
        .filter((l) => shown.has(l.participant_id))
        .sort((a, b) => Date.parse(a.scanned_at) - Date.parse(b.scanned_at))
        .forEach((l) => {
            const p = byId.get(l.participant_id) || {};
            wl.addRow([
                excelDate(l.scanned_at),
                p.participant_no ?? "",
                p.full_name ?? "",
                p.school ?? "",
                p.participant_type ?? "",
                l.event_day,
                cap(l.session),
                l.action === "time_in" ? "Time in" : "Time out",
            ]);
        });
    const lh = wl.getRow(1);
    lh.font = { bold: true };
    lh.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF2F2F2" },
    };
    lh.border = { bottom: { style: "thin", color: { argb: "FF000000" } } };
    wl.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: logCols.length },
    };

    onProgress("Creating the file");
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `participants-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
}
