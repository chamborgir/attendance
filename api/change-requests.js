// Vercel serverless function (admins only): approve or reject a participant's request to change their profile.
//   { action: 'approve' | 'reject', id }
// Approving a "remove merch receipt" request deletes the receipt image and clears the shirt size,
// so the participant can send a new one.
import { createClient } from "@supabase/supabase-js";
import { isMerchSize } from "../src/lib/merch.js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = "payment-proofs";

export default async function handler(req, res) {
    try {
        return await run(req, res);
    } catch (e) {
        return res
            .status(500)
            .json({
                error:
                    process.env.NODE_ENV === "production"
                        ? "Something went wrong."
                        : String(e?.message || e),
            });
    }
}

async function run(req, res) {
    if (req.method !== "POST")
        return res.status(405).json({ error: "Method not allowed" });
    if (!url || !serviceKey)
        return res
            .status(500)
            .json({
                error: "Server is missing SUPABASE_SERVICE_ROLE_KEY or the Supabase URL",
            });

    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const { data: caller, error: authError } = await admin.auth.getUser(token);
    if (authError || !caller?.user)
        return res.status(401).json({ error: "Not signed in" });
    const { data: me } = await admin
        .from("profiles")
        .select("role")
        .eq("id", caller.user.id)
        .maybeSingle();
    if (me?.role !== "admin")
        return res.status(403).json({ error: "Admins only" });

    const { action, id } = req.body || {};
    if (!["approve", "reject"].includes(action) || !id)
        return res.status(400).json({ error: "Unknown action" });

    // claim the pending request: two admins clicking at once cannot both win
    const { data: reqRow } = await admin
        .from("change_requests")
        .update({
            status: action === "approve" ? "approved" : "rejected",
            resolved_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("status", "pending")
        .select("id, user_id, kind, payload")
        .maybeSingle();
    if (!reqRow)
        return res
            .status(409)
            .json({ error: "This request was already handled." });

    const FILE =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$/;
    const p = reqRow.payload || {};
    const newFiles = [
        p.merch_proof_path,
        p.proof_path,
        p.size_fee_proof_path,
    ].filter((x) => typeof x === "string" && FILE.test(x));

    // a participant's profile changes: apply them all, or (when declined) throw away the pictures they uploaded
    if (reqRow.kind === "profile_change") {
        if (action === "reject") {
            if (newFiles.length)
                await admin.storage
                    .from(BUCKET)
                    .remove(newFiles)
                    .catch(() => {});
            return res.status(200).json({ ok: true });
        }
        const { data: reg } = await admin
            .from("registrations")
            .select(
                "id, proof_path, merch_proof_path, size_fee_proof_path",
            )
            .eq("user_id", reqRow.user_id)
            .maybeSingle();
        const regUpdate = {};
        const profUpdate = {};
        const oldFiles = [];
        const name = typeof p.full_name === "string" ? p.full_name.trim() : "";
        if (name && name.length <= 120) {
            regUpdate.full_name = name;
            profUpdate.full_name = name;
        }
        if (isMerchSize(p.merch_size)) {
            regUpdate.merch_size = p.merch_size;
            profUpdate.merch_size = p.merch_size;
        }
        if (FILE.test(p.merch_proof_path || "")) {
            regUpdate.merch_proof_path = p.merch_proof_path;
            if (reg?.merch_proof_path) oldFiles.push(reg.merch_proof_path);
        }
        if (FILE.test(p.proof_path || "")) {
            regUpdate.proof_path = p.proof_path;
            if (reg?.proof_path) oldFiles.push(reg.proof_path);
        }
        if (FILE.test(p.size_fee_proof_path || "")) {
            regUpdate.size_fee_proof_path = p.size_fee_proof_path;
            if (reg?.size_fee_proof_path)
                oldFiles.push(reg.size_fee_proof_path);
        }

        let failure = null;
        if (reg && Object.keys(regUpdate).length)
            failure = (
                await admin
                    .from("registrations")
                    .update(regUpdate)
                    .eq("id", reg.id)
            ).error;
        if (!failure && Object.keys(profUpdate).length)
            failure = (
                await admin
                    .from("profiles")
                    .update(profUpdate)
                    .eq("id", reqRow.user_id)
            ).error;
        if (failure) {
            // put the request back so it can be tried again
            await admin
                .from("change_requests")
                .update({ status: "pending", resolved_at: null })
                .eq("id", id);
            return res
                .status(500)
                .json({
                    error: `Could not apply the changes: ${failure.message}`,
                });
        }
        if (oldFiles.length)
            await admin.storage
                .from(BUCKET)
                .remove(oldFiles)
                .catch(() => {});
        return res.status(200).json({ ok: true });
    }

    if (action === "approve" && reqRow.kind === "remove_merch_proof") {
        const { data: reg } = await admin
            .from("registrations")
            .select("id, merch_proof_path")
            .eq("user_id", reqRow.user_id)
            .maybeSingle();
        if (reg?.merch_proof_path)
            await admin.storage
                .from(BUCKET)
                .remove([reg.merch_proof_path])
                .catch(() => {});
        if (reg)
            await admin
                .from("registrations")
                .update({ merch_size: null, merch_proof_path: null })
                .eq("id", reg.id);
        await admin
            .from("profiles")
            .update({ merch_size: null })
            .eq("id", reqRow.user_id);
    }
    return res.status(200).json({ ok: true });
}
