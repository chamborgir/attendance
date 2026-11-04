// Vercel serverless function: the participant taps "Activate my account" on the page opened
// from the approval email. No sign-in needed: the secret in the link proves who they are.
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export default async function handler(req, res) {
    if (req.method !== "POST")
        return res.status(405).json({ ok: false, error: "Method not allowed" });
    if (!url || !serviceKey)
        return res
            .status(500)
            .json({
                ok: false,
                error: "Server is missing SUPABASE_SERVICE_ROLE_KEY",
            });

    const token = String((req.body || {}).token || "");
    if (!/^[0-9a-f]{64}$/.test(token)) {
        return res
            .status(400)
            .json({
                ok: false,
                error: "This link is not complete. Open the link from your approval email again.",
            });
    }

    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });
    const hash = createHash("sha256").update(token).digest("hex");

    const { data: reg } = await admin
        .from("registrations")
        .select("id, user_id, status, activated_at, activation_expires, registration_option")
        .eq("activation_hash", hash)
        .maybeSingle();

    if (!reg || reg.status !== "approved" || !reg.user_id) {
        return res
            .status(400)
            .json({
                ok: false,
                error: "This link is not valid anymore. Ask the organizers to send you a new activation email.",
            });
    }
    const merchOnly = reg.registration_option === "merch_only";
    if (reg.activated_at)
        return res.status(200).json({ ok: true, already: true, merchOnly });
    if (
        !reg.activation_expires ||
        new Date(reg.activation_expires) < new Date()
    ) {
        return res
            .status(400)
            .json({
                ok: false,
                error: "This link has expired. Ask the organizers to send you a new activation email.",
            });
    }

    const { error } = await admin.auth.admin.updateUserById(reg.user_id, {
        email_confirm: true,
    });
    if (error)
        return res
            .status(500)
            .json({
                ok: false,
                error: "Could not activate your account. Please try again.",
            });

    await admin
        .from("registrations")
        .update({ activated_at: new Date().toISOString() })
        .eq("id", reg.id);
    return res.status(200).json({ ok: true, merchOnly });
}
