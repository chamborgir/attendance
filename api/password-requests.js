// Vercel serverless function: an admin approves or rejects a "forgot password" request.
// Approving creates a one-time reset link (Supabase) and emails it through our own SMTP (Mailjet).
// Needs SUPABASE_SERVICE_ROLE_KEY and SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, APP_URL.
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const esc = (s) =>
    String(s).replace(
        /[&<>"']/g,
        (c) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
            })[c],
    );

async function sendResetEmail({ to, name, link }) {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } =
        process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
        return {
            ok: false,
            reason: "Email is not set up on the server (SMTP settings are missing).",
        };
    }
    try {
        const { default: nodemailer } = await import("nodemailer");
        const port = Number(SMTP_PORT || 465);
        const transport = nodemailer.createTransport({
            host: SMTP_HOST,
            port,
            secure: port === 465,
            auth: { user: SMTP_USER, pass: SMTP_PASS },
        });
        await transport.sendMail({
            from: MAIL_FROM || SMTP_USER,
            to,
            subject: "Reset your password (check spam)",
            text: `Hi ${name},\n\nThe organizers approved your password request.\n\nIf this email is in your SPAM or JUNK folder, mark it "Not spam".\n\nChoose a new password here:\n${link}\n\nThe link works once. If you did not ask for this, ignore this email; your current password keeps working.`,
            html: `<h2>Reset your password</h2>
<p>Hi ${esc(name)},</p>
<p>The organizers approved your password request.</p>
<p style="padding:10px 12px;border:2px solid #000;border-radius:8px;font-weight:700">If this email landed in your SPAM or JUNK folder, mark it "Not spam" so the link works.</p>
<p><a href="${esc(link)}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#000;color:#fff;text-decoration:none;font-weight:600">Choose a new password</a></p>
<p style="color:#737373">If the button does not work, copy this address into your browser:<br>${esc(link)}</p>
<p style="color:#737373">The link works once. If you did not ask for this, ignore this email; your current password keeps working.</p>`,
        });
        return { ok: true };
    } catch (e) {
        return {
            ok: false,
            reason: e.message || "The email could not be sent.",
        };
    }
}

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
        .select("id, email, participant_id")
        .maybeSingle();
    if (!request)
        return res
            .status(409)
            .json({ error: "This request was already handled." });
    if (action === "reject") return res.status(200).json({ ok: true });

    const undo = () =>
        admin
            .from("password_requests")
            .update({ status: "pending", resolved_at: null })
            .eq("id", id);

    // 3. A one-time reset link. Supabase only creates it; we send it ourselves.
    const { data: link, error: linkError } =
        await admin.auth.admin.generateLink({
            type: "recovery",
            email: request.email,
        });
    const hashed = link?.properties?.hashed_token;
    if (linkError || !hashed) {
        await undo();
        return res
            .status(500)
            .json({
                error: `Could not create the reset link: ${linkError?.message || "no account for that email"}`,
            });
    }
    const appUrl = (process.env.APP_URL || req.headers.origin || "").replace(
        /\/$/,
        "",
    );
    const resetUrl = `${appUrl}/reset-password?token_hash=${encodeURIComponent(hashed)}`;

    // 4. Email it. If that fails, hand the link to the admin instead of losing it.
    const { data: person } = await admin
        .from("profiles")
        .select("full_name")
        .eq("id", request.participant_id)
        .single();
    const sent = await sendResetEmail({
        to: request.email,
        name: person?.full_name || "there",
        link: resetUrl,
    });
    if (sent.ok) return res.status(200).json({ ok: true, emailed: true });
    return res
        .status(200)
        .json({
            ok: true,
            emailed: false,
            reason: sent.reason,
            link: resetUrl,
        });
}
