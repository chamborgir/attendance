// Vercel serverless function: an admin approves, rejects or re-sends the activation email
// for a registration. (People register through /api/register and activate through /api/activate.)
// Needs SUPABASE_SERVICE_ROLE_KEY. For email also set SMTP_HOST, SMTP_PORT,
// SMTP_USER, SMTP_PASS and (optionally) MAIL_FROM and APP_URL (your site address).
import { createHash, randomBytes } from "node:crypto";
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

async function sendApprovalEmail({ to, name, link, merchOnly = false }) {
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
            subject: merchOnly
                ? "Your merch order is approved: activate your account"
                : "Your registration is approved: activate your account",
            text: `Hi ${name},\n\nGood news, your ${merchOnly ? "merch order" : "registration"} was approved.\n\nTo finish, activate your account here:\n${link}\n\nAfter that, sign in with the email and password you chose when you registered.${merchOnly ? " This account is for your merch order and does not include a participant number or QR code." : " You can then access your participant QR code."}\nIf the link has expired, ask the organizers to send a new one.`,
            html: `<p>Hi ${esc(name)},</p>
<p>Good news, your ${merchOnly ? "merch order" : "registration"} was approved.</p>
<p>To finish, activate your account:</p>
<p><a href="${esc(link)}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#000;color:#fff;text-decoration:none;font-weight:600">Activate my account</a></p>
<p style="color:#737373">After that, sign in with the email and password you chose when you registered.${merchOnly ? " This account is for your merch order and does not include a participant number or QR code." : " You can then access your participant QR code."} If the button does not work, copy this address into your browser:<br>${esc(link)}</p>
<p style="color:#737373">If the link has expired, ask the organizers to send a new one.</p>`,
        });
        return { ok: true };
    } catch (e) {
        return {
            ok: false,
            reason: e.message || "The email could not be sent.",
        };
    }
}

async function sendRejectionEmail({ to, name, reason }) {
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
        const safeReason = esc(reason).replace(/\r?\n/g, "<br>");
        const transport = nodemailer.createTransport({
            host: SMTP_HOST,
            port,
            secure: port === 465,
            auth: { user: SMTP_USER, pass: SMTP_PASS },
        });
        await transport.sendMail({
            from: MAIL_FROM || SMTP_USER,
            to,
            subject: "Update about your registration",
            text: `Hi ${name},\n\nUnfortunately, your registration was not approved.\n\nMessage from the organizers:\n${reason}\n\nYou may register again after addressing this issue. If you have questions, please contact the organizers.`,
            html: `<p>Hi ${esc(name)},</p>
<p>Unfortunately, your registration was not approved.</p>
<p><strong>Message from the organizers:</strong></p>
<p>${safeReason}</p>
<p>You may register again after addressing this issue. If you have questions, please contact the organizers.</p>`,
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
        return res.status(500).json({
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
        return res.status(401).json({
            error: "Not signed in",
            detail: authError?.message || "no sign-in token was sent",
        });
    const { data: me } = await admin
        .from("profiles")
        .select("role")
        .eq("id", caller.user.id)
        .single();
    if (me?.role !== "admin")
        return res.status(403).json({ error: "Admins only" });

    const { action, id } = req.body || {};
    const rejectionReason =
        typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (
        !id ||
        !["approve", "reject", "resend", "resend_rejection"].includes(action)
    )
        return res.status(400).json({ error: "Unknown action" });
    if (
        action === "reject" &&
        (!rejectionReason || rejectionReason.length > 2000)
    )
        return res.status(400).json({
            error: "A rejection message of 1 to 2000 characters is required.",
        });

    const appUrl = (process.env.APP_URL || req.headers.origin || "").replace(
        /\/$/,
        "",
    );

    // 2. Reject: only a pending application can be rejected, and only one admin can win it
    if (action === "reject") {
        const { data: rejected, error: rejectError } = await admin
            .from("registrations")
            .update({
                status: "rejected",
                reviewed_at: new Date().toISOString(),
                reviewed_by: caller.user.id,
                rejection_reason: rejectionReason,
                rejection_email_sent_at: null,
                rejection_email_error: null,
            })
            .eq("id", id)
            .eq("status", "pending")
            .select("id, user_id, email, full_name")
            .maybeSingle();
        if (rejectError)
            return res.status(500).json({
                error: `Could not reject the registration: ${rejectError.message}`,
            });
        if (!rejected)
            return res
                .status(409)
                .json({ error: "This registration was already handled." });
        // the inactive account is removed, so the person can register again with the same email
        if (rejected.user_id)
            await admin.auth.admin.deleteUser(rejected.user_id).catch(() => {});
        const sent = await sendRejectionEmail({
            to: rejected.email,
            name: rejected.full_name,
            reason: rejectionReason,
        });
        const { error: saveEmailError } = await admin
            .from("registrations")
            .update(
                sent.ok
                    ? {
                          rejection_email_sent_at: new Date().toISOString(),
                          rejection_email_error: null,
                      }
                    : { rejection_email_error: sent.reason },
            )
            .eq("id", id);
        if (saveEmailError)
            console.error(
                "Could not save rejection email status",
                saveEmailError,
            );
        return res.status(200).json({
            ok: true,
            emailed: sent.ok,
            reason: sent.reason,
            trackingError: saveEmailError?.message,
        });
    }

    if (action === "resend_rejection") {
        const { data: rejected, error: lookupError } = await admin
            .from("registrations")
            .select("email, full_name, rejection_reason")
            .eq("id", id)
            .eq("status", "rejected")
            .maybeSingle();
        if (lookupError)
            return res.status(500).json({
                error: `Could not load the rejection: ${lookupError.message}`,
            });
        if (!rejected)
            return res.status(409).json({
                error: "Only rejected registrations can receive a rejection email.",
            });
        if (!rejected.rejection_reason)
            return res.status(409).json({
                error: "This rejection has no saved message to send.",
            });
        const sent = await sendRejectionEmail({
            to: rejected.email,
            name: rejected.full_name,
            reason: rejected.rejection_reason,
        });
        const { error: saveEmailError } = await admin
            .from("registrations")
            .update(
                sent.ok
                    ? {
                          rejection_email_sent_at: new Date().toISOString(),
                          rejection_email_error: null,
                      }
                    : { rejection_email_error: sent.reason },
            )
            .eq("id", id);
        if (saveEmailError)
            console.error(
                "Could not save rejection email status",
                saveEmailError,
            );
        return res.status(200).json({
            ok: true,
            emailed: sent.ok,
            reason: sent.reason,
            trackingError: saveEmailError?.message,
        });
    }

    // 3. Approve: claim the pending application (two admins clicking at once cannot both win)
    let reg;
    if (action === "approve") {
        const { data } = await admin
            .from("registrations")
            .update({
                status: "approved",
                reviewed_at: new Date().toISOString(),
                reviewed_by: caller.user.id,
            })
            .eq("id", id)
            .eq("status", "pending")
            .select("*")
            .maybeSingle();
        reg = data;
        if (!reg)
            return res
                .status(409)
                .json({ error: "This registration was already handled." });
    } else {
        const { data } = await admin
            .from("registrations")
            .select("*")
            .eq("id", id)
            .eq("status", "approved")
            .maybeSingle();
        reg = data;
        if (!reg)
            return res
                .status(409)
                .json({ error: "Only approved registrations can be re-sent." });
    }

    const undo = () =>
        action === "approve"
            ? admin
                  .from("registrations")
                  .update({
                      status: "pending",
                      reviewed_at: null,
                      reviewed_by: null,
                  })
                  .eq("id", id)
            : Promise.resolve();

    // 4. The account was created when the person registered (inactive, with their own password)
    const userId = reg.user_id;
    if (!userId) {
        await undo();
        return res.status(409).json({
            error: "This registration has no account behind it (it was made with the old form). Reject it and ask the person to register again.",
        });
    }
    if (action === "resend" && reg.activated_at) {
        return res
            .status(409)
            .json({ error: "This person already activated their account." });
    }

    // 5. Approving creates their profile, participant number and marks them as paid
    const { data: existing } = await admin
        .from("profiles")
        .select("id, participant_no")
        .eq("id", userId)
        .maybeSingle();
    if (reg.registration_option === "merch_only") {
        const fields = {
            full_name: reg.full_name,
            school: reg.school,
            participant_type: "Delegate",
            merch_size: reg.merch_size ?? null,
            email: reg.email,
            role: "participant",
            is_paid: true,
            participant_no: null,
        };
        const { error } = existing
            ? await admin.from("profiles").update(fields).eq("id", userId)
            : await admin
                  .from("profiles")
                  .insert({ id: userId, ...fields });
        if (error) {
            await undo();
            return res.status(500).json({
                error: `Could not create the merch-only account: ${error.message}`,
            });
        }
    } else if (!existing || !existing.participant_no) {
        const fields = {
            full_name: reg.full_name,
            school: reg.school,
            participant_type: reg.participant_type,
            merch_size: reg.merch_size ?? null,
            email: reg.email,
            role: "participant",
            is_paid: true,
        };
        // The database selects a random unused number; retry if concurrent approvals collide.
        let problem = null;
        for (let attempt = 0; attempt < 5; attempt += 1) {
            const { data: number, error: numberError } = await admin.rpc(
                "next_participant_no",
            );
            if (numberError) {
                problem = numberError;
                break;
            }
            // a profile can already exist without a number (made by an older version of the sign-up trigger): fill it in
            const { error } = existing
                ? await admin
                      .from("profiles")
                      .update({ ...fields, participant_no: number })
                      .eq("id", userId)
                : await admin.from("profiles").insert({
                      id: userId,
                      ...fields,
                      participant_no: number,
                  });
            problem = error;
            if (!error || error.code !== "23505") break;
        }
        if (problem) {
            await undo();
            return res.status(500).json({
                error: `Could not create the participant: ${problem.message}`,
            });
        }
    } else {
        const { error } = await admin
            .from("profiles")
            .update({
                full_name: reg.full_name,
                school: reg.school,
                participant_type: reg.participant_type,
                merch_size: reg.merch_size ?? null,
                email: reg.email,
                role: "participant",
                is_paid: true,
            })
            .eq("id", userId);
        if (error) {
            await undo();
            return res.status(500).json({
                error: `Could not update the participant: ${error.message}`,
            });
        }
    }

    // 6. A fresh activation link (only its hash is stored). It goes to our own page and is used
    //    only when the person taps the button, so email scanners cannot use it up.
    const secret = randomBytes(32).toString("hex");
    const days = 7;
    await admin
        .from("registrations")
        .update({
            activation_hash: createHash("sha256").update(secret).digest("hex"),
            activation_expires: new Date(
                Date.now() + days * 86400000,
            ).toISOString(),
        })
        .eq("id", id);
    const activateUrl = `${appUrl}/activate?token=${secret}`;

    // 7. Email it. If that fails, give the link to the admin instead of losing it.
    const sent = await sendApprovalEmail({
        to: reg.email,
        name: reg.full_name,
        link: activateUrl,
        merchOnly: reg.registration_option === "merch_only",
    });
    await admin
        .from("registrations")
        .update(
            sent.ok
                ? { email_sent_at: new Date().toISOString(), email_error: null }
                : { email_error: sent.reason },
        )
        .eq("id", id);
    if (sent.ok) return res.status(200).json({ ok: true, emailed: true });
    return res.status(200).json({
        ok: true,
        emailed: false,
        reason: sent.reason,
        link: activateUrl,
    });
}
