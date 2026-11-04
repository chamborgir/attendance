// Vercel serverless function (public): saves the shirt size and the merch receipt for a registration
// that was just submitted. The registration id is a random uuid only the registrant knows.
// Safe to call again after a dropped connection.
import { createClient } from "@supabase/supabase-js";
import { isMerchSize } from "../src/lib/merch.js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FILE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$/;

export default async function handler(req, res) {
    if (req.method !== "POST")
        return res.status(405).json({ ok: false, error: "method" });
    if (!url || !serviceKey)
        return res.status(500).json({ ok: false, error: "server_config" });

    const b = req.body || {};
    const id = String(b.id || "");
    const size = String(b.size || "").trim().toUpperCase();
    const proof = String(b.proof || "");
    if (!UUID.test(id) || !isMerchSize(size) || !FILE.test(proof))
        return res.status(400).json({ ok: false, error: "invalid" });

    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: reg, error: lookupError } = await admin
        .from("registrations")
        .select("id, status, merch_proof_path")
        .eq("id", id)
        .maybeSingle();
    if (lookupError) {
        console.error("Could not look up registration for shirt order", lookupError);
        return res.status(500).json({
            ok: false,
            error: "database_lookup",
            code: lookupError.code || "unknown",
        });
    }
    if (!reg) return res.status(404).json({ ok: false, error: "not_found" });
    if (reg.status === "rejected")
        return res.status(409).json({ ok: false, error: "rejected" });
    if (reg.merch_proof_path && reg.merch_proof_path !== proof)
        return res.status(200).json({ ok: true }); // already saved

    const { error } = await admin
        .from("registrations")
        .update({ merch_size: size, merch_proof_path: proof })
        .eq("id", id);
    if (error) {
        console.error("Could not save shirt order", error);
        return res.status(500).json({
            ok: false,
            error: error.code === "23514" ? "size_constraint" : "database_update",
            code: error.code || "unknown",
        });
    }
    return res.status(200).json({ ok: true });
}
