// Vercel serverless function: lets an admin create and delete volunteer
// (scanner) accounts. Uses the service role key, which must NEVER be
// exposed to the browser: set SUPABASE_SERVICE_ROLE_KEY in Vercel only.
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export default async function handler(req, res) {
    if (req.method !== "POST")
        return res.status(405).json({ error: "Method not allowed" });
    if (!url || !serviceKey) {
        return res
            .status(500)
            .json({
                error: "Server is missing SUPABASE_SERVICE_ROLE_KEY or the Supabase URL",
            });
    }

    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Who is calling?
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const { data: caller, error: authError } = await admin.auth.getUser(token);
    if (authError || !caller?.user)
        return res.status(401).json({ error: "Not signed in" });

    // 2. Only admins may continue
    const { data: me } = await admin
        .from("profiles")
        .select("role")
        .eq("id", caller.user.id)
        .single();
    if (me?.role !== "admin")
        return res.status(403).json({ error: "Admins only" });

    const { action, ...body } = req.body || {};

    // 3a. Create a volunteer
    if (action === "create") {
        const email = String(body.email || "")
            .trim()
            .toLowerCase();
        const fullName = String(body.full_name || "").trim();
        const password = String(body.password || "");
        if (!fullName || !email)
            return res
                .status(400)
                .json({ error: "Name and email are required" });
        if (password.length < 6)
            return res
                .status(400)
                .json({ error: "Password must be at least 6 characters" });

        const { data, error } = await admin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name: fullName },
        });
        if (error) return res.status(400).json({ error: error.message });

        // the sign-up trigger already created the profile as a participant
        const { error: roleError } = await admin
            .from("profiles")
            .update({ role: "staff" })
            .eq("id", data.user.id);
        if (roleError) {
            await admin.auth.admin.deleteUser(data.user.id);
            return res.status(500).json({ error: roleError.message });
        }
        return res.status(200).json({ ok: true });
    }

    // 3b. Delete a volunteer (never an admin or a participant)
    if (action === "delete") {
        const { data: target } = await admin
            .from("profiles")
            .select("role")
            .eq("id", body.id)
            .single();
        if (target?.role !== "staff") {
            return res
                .status(400)
                .json({ error: "Only volunteer accounts can be removed here" });
        }
        const { error } = await admin.auth.admin.deleteUser(body.id);
        if (error) return res.status(500).json({ error: error.message });
        return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "Unknown action" });
}
