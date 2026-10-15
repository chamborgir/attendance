// Vercel serverless function (admins only): create/revoke invitation links for volunteers,
// and approve/reject the volunteers who signed up with them.
//   { action: 'create',  email?, days?, max_uses? }  -> { link, emailed }
//   { action: 'revoke',  id }
//   { action: 'approve', id }   (request id)
//   { action: 'reject',  id }
import { createHash, randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const esc = (s) =>
    String(s).replace(
        /[&<>"]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );

async function sendMail({ to, subject, text, html }) {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } =
        process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS)
        return {
            ok: false,
            reason: "Email is not set up on the server (SMTP settings are missing).",
        };
    try {
        const transport = nodemailer.createTransport({
            host: SMTP_HOST,
            port: Number(SMTP_PORT || 587),
            secure: Number(SMTP_PORT) === 465,
            auth: { user: SMTP_USER, pass: SMTP_PASS },
        });
        await transport.sendMail({
            from: MAIL_FROM || SMTP_USER,
            to,
            subject,
            text,
            html,
        });
        return { ok: true };
    } catch (e) {
        return { ok: false, reason: String(e?.message || e) };
    }
}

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

    // Only signed-in admins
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

    const appUrl = (process.env.APP_URL || req.headers.origin || "").replace(
        /\/+$/,
        "",
    );
    const { action, ...b } = req.body || {};
    const id = String(b.id || "");

    // ---------- create an invitation link
    if (action === "create") {
        const email = String(b.email || "")
            .trim()
            .toLowerCase();
        if (email && !EMAIL.test(email))
            return res
                .status(400)
                .json({ error: "That email address does not look right." });
        const days = Math.min(Math.max(parseInt(b.days, 10) || 7, 1), 30);
        const maxUses = Math.min(
            Math.max(parseInt(b.max_uses, 10) || 1, 1),
            50,
        );

        const secret = randomBytes(32).toString("hex");
        const { error } = await admin.from("volunteer_invites").insert({
            token_hash: createHash("sha256").update(secret).digest("hex"),
            sent_to: email || null,
            max_uses: maxUses,
            expires_at: new Date(Date.now() + days * 86400000).toISOString(),
            created_by: caller.user.id,
        });
        if (error)
            return res
                .status(500)
                .json({ error: `Could not create the link: ${error.message}` });

        const link = `${appUrl}/volunteer-signup?token=${secret}`;
        if (!email)
            return res.status(200).json({ ok: true, link, emailed: false });

        const sent = await sendMail({
            to: email,
            subject: "You are invited to be a volunteer (attendance scanner)",
            text: `You have been invited to help scan attendance at the event.\n\nCreate your volunteer account here (valid for ${days} days):\n${link}\n\nAn admin will approve your account, then you can sign in.\nIf you do not see more emails from us, check your spam folder.`,
            html: `<p>You have been invited to help scan attendance at the event.</p>
<p><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;border-radius:6px;text-decoration:none">Create my volunteer account</a></p>
<p>The link is valid for ${days} days. An admin will approve your account, then you can sign in.</p>
<p><strong>Please check your spam folder</strong> if you do not see our emails.</p>`,
        });
        return res
            .status(200)
            .json({
                ok: true,
                link,
                emailed: sent.ok,
                reason: sent.ok ? undefined : sent.reason,
            });
    }

    // ---------- revoke a link
    if (action === "revoke") {
        const { data } = await admin
            .from("volunteer_invites")
            .update({ revoked_at: new Date().toISOString() })
            .eq("id", id)
            .is("revoked_at", null)
            .select("id")
            .maybeSingle();
        if (!data)
            return res
                .status(409)
                .json({ error: "This link was already revoked." });
        return res.status(200).json({ ok: true });
    }

    if (action !== "approve" && action !== "reject")
        return res.status(400).json({ error: "Unknown action" });

    // ---------- approve / reject: only one admin can win (atomic claim)
    const status = action === "approve" ? "approved" : "rejected";
    const { data: r } = await admin
        .from("volunteer_requests")
        .update({
            status,
            reviewed_at: new Date().toISOString(),
            reviewed_by: caller.user.id,
        })
        .eq("id", id)
        .eq("status", "pending")
        .select("id, user_id, full_name, email")
        .maybeSingle();
    if (!r)
        return res
            .status(409)
            .json({ error: "This request was already handled." });
    const undo = () =>
        admin
            .from("volunteer_requests")
            .update({ status: "pending", reviewed_at: null, reviewed_by: null })
            .eq("id", id);

    if (action === "reject") {
        // remove the inactive account so the person can be invited again
        if (r.user_id)
            await admin.auth.admin.deleteUser(r.user_id).catch(() => {});
        return res.status(200).json({ ok: true });
    }

    if (!r.user_id) {
        await undo();
        return res
            .status(409)
            .json({
                error: "This request has no account behind it. Reject it and send a new invitation.",
            });
    }

    const { error: confirmError } = await admin.auth.admin.updateUserById(
        r.user_id,
        { email_confirm: true },
    );
    if (confirmError) {
        await undo();
        return res
            .status(500)
            .json({
                error: `Could not activate the account: ${confirmError.message}`,
            });
    }

    const { data: existing } = await admin
        .from("profiles")
        .select("id")
        .eq("id", r.user_id)
        .maybeSingle();
    const { error: profileError } = existing
        ? await admin
              .from("profiles")
              .update({ role: "staff", participant_no: null })
              .eq("id", r.user_id)
        : await admin
              .from("profiles")
              .insert({
                  id: r.user_id,
                  full_name: r.full_name,
                  school: "",
                  email: r.email,
                  role: "staff",
              });
    if (profileError) {
        await admin.auth.admin
            .updateUserById(r.user_id, { email_confirm: false })
            .catch(() => {});
        await undo();
        return res
            .status(500)
            .json({
                error: `Could not create the volunteer profile: ${profileError.message}`,
            });
    }

    const sent = await sendMail({
        to: r.email,
        subject: "Your volunteer account is approved",
        text: `Hi ${r.full_name},\n\nYour volunteer account is approved. Sign in here with the email and password you chose:\n${appUrl}\n\nIf you do not see our emails, check your spam folder.`,
        html: `<p>Hi ${esc(r.full_name)},</p><p>Your volunteer account is approved. Sign in with the email and password you chose:</p>
<p><a href="${esc(appUrl)}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;border-radius:6px;text-decoration:none">Sign in</a></p>
<p><strong>Please check your spam folder</strong> if you do not see our emails.</p>`,
    });
    return res.status(200).json({ ok: true, emailed: sent.ok });
}
