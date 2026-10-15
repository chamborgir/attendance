// Vercel serverless function (public, no sign-in): a volunteer opens an invitation link and
// creates their account. The account stays INACTIVE until an admin approves it.
//   POST { action: 'check',  token }                       -> is the link still usable?
//   POST { action: 'signup', token, name, email, password } -> create the pending account
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const BAD_LINK =
    "This invitation link is not valid anymore. Ask the admin for a new one.";

export default async function handler(req, res) {
    try {
        return await run(req, res);
    } catch (e) {
        return res
            .status(500)
            .json({
                ok: false,
                error: "Something went wrong. Please try again.",
                detail:
                    process.env.NODE_ENV === "production"
                        ? undefined
                        : String(e?.message || e),
            });
    }
}

async function run(req, res) {
    if (req.method !== "POST")
        return res.status(405).json({ ok: false, error: "Method not allowed" });
    if (!url || !serviceKey)
        return res
            .status(500)
            .json({
                ok: false,
                error: "Server is missing SUPABASE_SERVICE_ROLE_KEY",
            });

    const b = req.body || {};
    const token = String(b.token || "");
    if (!/^[0-9a-f]{64}$/.test(token))
        return res
            .status(400)
            .json({
                ok: false,
                error: "This link is not complete. Open the invitation link again.",
            });

    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });
    const hash = createHash("sha256").update(token).digest("hex");

    // ---- check: only says whether the link works
    if (b.action === "check") {
        const { data: inv } = await admin
            .from("volunteer_invites")
            .select("uses, max_uses, expires_at, revoked_at")
            .eq("token_hash", hash)
            .maybeSingle();
        const ok =
            inv &&
            !inv.revoked_at &&
            new Date(inv.expires_at) > new Date() &&
            inv.uses < inv.max_uses;
        return ok
            ? res.status(200).json({ ok: true })
            : res.status(400).json({ ok: false, error: BAD_LINK });
    }

    if (b.action !== "signup")
        return res.status(400).json({ ok: false, error: "Unknown action" });

    const name = String(b.name || "")
        .trim()
        .slice(0, 120);
    const email = String(b.email || "")
        .trim()
        .toLowerCase();
    const password = String(b.password || "");
    if (!name)
        return res
            .status(400)
            .json({ ok: false, error: "Enter your full name." });
    if (email.length > 254 || !EMAIL.test(email))
        return res
            .status(400)
            .json({ ok: false, error: "Enter a valid email address." });
    if (password.length < 8 || password.length > 72)
        return res
            .status(400)
            .json({ ok: false, error: "Password must be 8 to 72 characters." });

    // 1. Already an account, or already waiting?
    const { data: account } = await admin
        .from("profiles")
        .select("id")
        .eq("email", email)
        .maybeSingle();
    if (account)
        return res
            .status(409)
            .json({
                ok: false,
                error: "This email already has an account. Sign in instead.",
            });
    const { data: waiting } = await admin
        .from("volunteer_requests")
        .select("id")
        .eq("status", "pending")
        .ilike("email", email)
        .maybeSingle();
    if (waiting)
        return res
            .status(409)
            .json({
                ok: false,
                error: "This email already sent a request. Wait for the admin to approve it.",
            });

    // 2. Use up one slot of the invite (atomic)
    const { data: inviteId } = await admin.rpc("claim_volunteer_invite", {
        p_hash: hash,
    });
    if (!inviteId) return res.status(400).json({ ok: false, error: BAD_LINK });
    const giveBack = () =>
        admin.rpc("release_volunteer_invite", { p_id: inviteId }).then(
            () => {},
            () => {},
        );

    // 3. Create the inactive account (staff role comes from app_metadata, which users cannot edit)
    const create = () =>
        admin.auth.admin.createUser({
            email,
            password,
            email_confirm: false,
            user_metadata: { full_name: name, pending: true },
            app_metadata: { role: "staff" },
        });
    let { data: created, error: createError } = await create();

    if (!created?.user) {
        // maybe an earlier attempt was cut off half way: an inactive account with no profile and no application
        const { data: leftover } = await admin.rpc("pending_user_id", {
            p_email: email,
        });
        if (leftover) {
            const { data: reg } = await admin
                .from("registrations")
                .select("id")
                .eq("user_id", leftover)
                .maybeSingle();
            if (!reg) {
                await admin.auth.admin.deleteUser(leftover).catch(() => {});
                ({ data: created, error: createError } = await create());
            }
        }
    }
    if (!created?.user) {
        await giveBack();
        const taken = /already|registered|exists/i.test(
            createError?.message || "",
        );
        return res.status(taken ? 409 : 500).json({
            ok: false,
            error: taken
                ? "This email is already used. Use another email or sign in."
                : "Could not create the account. Please try again.",
        });
    }

    // 4. Save the request for the admin
    const { error: insertError } = await admin
        .from("volunteer_requests")
        .insert({
            invite_id: inviteId,
            user_id: created.user.id,
            full_name: name,
            email,
        });
    if (insertError) {
        await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
        await giveBack();
        const dup = insertError.code === "23505";
        return res.status(dup ? 409 : 500).json({
            ok: false,
            error: dup
                ? "This email already sent a request. Wait for the admin to approve it."
                : "Could not save your request. Please try again.",
        });
    }

    return res.status(200).json({ ok: true });
}
