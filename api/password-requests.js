// Vercel serverless function: an admin approves or rejects a "forgot password" request.
// Approving makes SUPABASE send the participant its own password reset email.
// Needs SUPABASE_SERVICE_ROLE_KEY and VITE_SUPABASE_ANON_KEY. Optional: APP_URL (your site address).
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey =
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;

export default async function handler(req, res) {
    if (req.method !== "POST")
        return res.status(405).json({ error: "Method not allowed" });
    if (!url || !serviceKey || !anonKey) {
        return res
            .status(500)
            .json({
                error: "Server is missing the Supabase URL, anon key or SUPABASE_SERVICE_ROLE_KEY",
            });
    }

    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Who is calling? Admins only.
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const { data: caller, error: authError } = await admin.auth.getUser(token);
    if (authError || !caller?.user)
        return res.status(401).json({ error: "Not signed in" });
    const { data: me } = await admin
        .from("profiles")
        .select("role")
        .eq("id", caller.user.id)
        .single();
    if (me?.role !== "admin")
        return res.status(403).json({ error: "Admins only" });

    const { action, id } = req.body || {};
    if (!id || !["approve", "reject"].includes(action))
        return res.status(400).json({ error: "Unknown action" });

    // 2. Claim the request (only one admin can win a pending request)
    const { data: request } = await admin
        .from("password_requests")
        .update({
            status: action === "approve" ? "approved" : "rejected",
            resolved_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("status", "pending")
        .select("id, email")
        .maybeSingle();
    if (!request)
        return res
            .status(409)
            .json({ error: "This request was already handled." });
    if (action === "reject") return res.status(200).json({ ok: true });

    // 3. Approve: Supabase sends the reset email (the person then picks their own new password)
    const appUrl = (process.env.APP_URL || req.headers.origin || "").replace(
        /\/$/,
        "",
    );
    const mailer = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await mailer.auth.resetPasswordForEmail(request.email, {
        redirectTo: `${appUrl}/reset-password`,
    });
    if (error) {
        // put it back so the admin can try again
        await admin
            .from("password_requests")
            .update({ status: "pending", resolved_at: null })
            .eq("id", id);
        return res.status(502).json({
            error: /rate limit/i.test(error.message)
                ? "Supabase is limiting how many emails it sends. Wait a few minutes and try again, or set up custom SMTP in Supabase."
                : `Supabase could not send the email: ${error.message}`,
        });
    }
    return res.status(200).json({ ok: true, emailed: true });
}
