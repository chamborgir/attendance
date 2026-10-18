// Vercel serverless function (admins only): permanently delete a participant.
//   { action: 'delete', id }
// Removes the login account (the profile and all of that person's scans are removed with it)
// and their registration record, so the person can register again later if needed.
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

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

    // only signed-in admins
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
    if (action !== "delete")
        return res.status(400).json({ error: "Unknown action" });

    // never an admin or a volunteer
    const { data: target } = await admin
        .from("profiles")
        .select("role, email")
        .eq("id", String(id || ""))
        .maybeSingle();
    if (!target)
        return res.status(404).json({ error: "Participant not found" });
    if (target.role !== "participant")
        return res
            .status(400)
            .json({ error: "Only participant accounts can be deleted here" });

    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) return res.status(500).json({ error: error.message });

    // also drop the registration record so the email is free again (best effort)
    if (target.email)
        await admin.from("registrations").delete().ilike("email", target.email);

    return res.status(200).json({ ok: true });
}
