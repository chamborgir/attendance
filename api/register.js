// Vercel serverless function: a participant, volunteer, or merch-only student registers.
// It creates their account with the password they chose, but the account stays inactive
// (email not confirmed, no profile) until an admin approves the proof of payment.
// Needs SUPABASE_SERVICE_ROLE_KEY. Safe to call again after a dropped connection.
import { createClient } from "@supabase/supabase-js";
import {
    isMerchSize,
    MERCH_ITEMS,
    requiresSizeFeeProof,
} from "../src/lib/merch.js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TYPES = ["Delegate", "Volunteer"];
const OPTIONS = ["registration_fee", "merch_only"];

export default async function handler(req, res) {
    if (req.method !== "POST")
        return res.status(405).json({ ok: false, error: "method" });
    if (!url || !serviceKey)
        return res
            .status(500)
            .json({
                ok: false,
                error: "server",
                message: "Server is missing SUPABASE_SERVICE_ROLE_KEY",
            });

    const b = req.body || {};
    const id = String(b.id || "");
    const name = String(b.name || "")
        .trim()
        .slice(0, 120);
    const school = String(b.school || "")
        .trim()
        .slice(0, 120);
    const registrationOption = String(b.registrationOption || "");
    const merchOnly = registrationOption === "merch_only";
    // Keep this value compatible with existing participant_type constraints;
    // registration_option is the source of truth for merch-only applications.
    const participantType = merchOnly
        ? "Delegate"
        : String(b.participantType || "");
    const rawMerchOrder = Array.isArray(b.merchOrder) ? b.merchOrder : [];
    const validMerchOrder =
        rawMerchOrder.length > 0 &&
        rawMerchOrder.every(
            (line) =>
                line &&
                typeof line === "object" &&
                !Array.isArray(line) &&
                MERCH_ITEMS.includes(line.item) &&
                Number.isSafeInteger(line.quantity) &&
                line.quantity > 0 &&
                line.quantity <= 99 &&
                (line.item === "shirt"
                    ? typeof line.size === "string" &&
                      isMerchSize(line.size.trim().toUpperCase())
                    : line.size === undefined),
        ) &&
        rawMerchOrder
            .filter(({ item }) => item === "shirt")
            .reduce((total, { quantity }) => total + quantity, 0) <=
            99 &&
        rawMerchOrder
            .filter(({ item }) => item === "lanyard")
            .reduce((total, { quantity }) => total + quantity, 0) <=
            99;
    const merchOrder = validMerchOrder
        ? rawMerchOrder.map((line) =>
              line.item === "shirt"
                  ? { ...line, size: line.size.trim().toUpperCase() }
                  : line,
          )
        : [];
    const orderItems = [...new Set(merchOrder.map(({ item }) => item))];
    const merchSize = String(
        (merchOnly
            ? merchOrder.find(({ item }) => item === "shirt")?.size
            : b.merchSize) || "",
    )
        .trim()
        .toUpperCase();
    const rawMerchItems = Array.isArray(b.merchItems) ? b.merchItems : [];
    const merchItems = merchOnly
        ? orderItems
        : MERCH_ITEMS.filter((item) => rawMerchItems.includes(item));
    const selectedMerch = merchOnly ? merchItems : ["shirt", "lanyard"];
    const includesShirt = selectedMerch.includes("shirt");
    const email = String(b.email || "")
        .trim()
        .toLowerCase();
    const password = String(b.password || "");
    const proof = String(b.proof || "");
    const sizeFeeProof = String(b.sizeFeeProof || "");
    const validSizeFeeProof = [
        `${id}-size-fee.webp`,
        `${id}-size-fee.jpg`,
    ].includes(sizeFeeProof);

    if (
        !UUID.test(id) ||
        !name ||
        !school ||
        !OPTIONS.includes(registrationOption) ||
        (!merchOnly && !TYPES.includes(participantType)) ||
        (merchOnly && !validMerchOrder) ||
        (merchOnly &&
            (rawMerchItems.length !== merchItems.length ||
                rawMerchItems.some((item) => !merchItems.includes(item)))) ||
        (includesShirt && !isMerchSize(merchSize)) ||
        (!includesShirt && Boolean(merchSize)) ||
        email.length > 254 ||
        !EMAIL.test(email) ||
        password.length < 8 ||
        password.length > 72 ||
        !new RegExp(`^${id}\\.(webp|jpg)$`).test(proof) ||
        (registrationOption === "registration_fee" &&
            includesShirt &&
            requiresSizeFeeProof(merchSize) &&
            !validSizeFeeProof) ||
        (sizeFeeProof && !validSizeFeeProof)
    ) {
        return res.status(400).json({ ok: false, error: "invalid" });
    }

    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. The same submission arriving twice (slow network, double tap): report what is saved
    const { data: same, error: sameError } = await admin
        .from("registrations")
        .select("status")
        .eq("id", id)
        .maybeSingle();
    if (sameError)
        return res.status(500).json({
            ok: false,
            error: "server",
            message: sameError.message,
        });
    if (same?.status === "rejected") {
        const { error: deleteError } = await admin
            .from("registrations")
            .delete()
            .eq("id", id)
            .eq("status", "rejected");
        if (deleteError)
            return res.status(500).json({
                ok: false,
                error: "server",
                message: deleteError.message,
            });
    } else if (same) {
        return res.status(200).json({ ok: true, status: same.status });
    }

    // 2. Already a real account?
    const { data: account } = await admin
        .from("profiles")
        .select("id")
        .eq("email", email)
        .maybeSingle();
    if (account)
        return res.status(409).json({ ok: false, error: "already_registered" });

    // 3. Already applied? (someone who was rejected may apply again)
    const { data: earlier } = await admin
        .from("registrations")
        .select("id, status")
        .eq("email", email)
        .maybeSingle();
    if (earlier) {
        if (earlier.status !== "rejected")
            return res
                .status(409)
                .json({ ok: false, error: "already_submitted" });
        await admin.from("registrations").delete().eq("id", earlier.id);
    }

    // 4. Create the inactive account
    const meta = { full_name: name, school, pending: true };
    let userId;
    let fresh = false;
    const { data: created, error: createError } =
        await admin.auth.admin.createUser({
            email,
            password,
            email_confirm: false,
            user_metadata: meta,
        });
    if (created?.user) {
        userId = created.user.id;
        fresh = true;
    } else {
        // maybe left behind by an earlier attempt that was cut off half way
        const { data: leftover } = await admin.rpc("pending_user_id", {
            p_email: email,
        });
        if (!leftover) {
            const taken = /already|registered|exists/i.test(
                createError?.message || "",
            );
            return res.status(taken ? 409 : 500).json({
                ok: false,
                error: taken ? "already_registered" : "server",
                message: createError?.message,
            });
        }
        userId = leftover;
        await admin.auth.admin.updateUserById(userId, {
            password,
            user_metadata: meta,
        });
    }

    // 5. Save the application
    const { error: insertError } = await admin
        .from("registrations")
        .insert({
            id,
            full_name: name,
            school,
            participant_type: participantType,
            registration_option: registrationOption,
            merch_items: selectedMerch,
            merch_size: includesShirt ? merchSize : null,
            merch_order: merchOnly ? merchOrder : null,
            email,
            proof_path: proof,
            size_fee_proof_path: sizeFeeProof || null,
            user_id: userId,
        });
    if (insertError) {
        // a parallel copy of this same request may have won: that is fine
        const { data: now } = await admin
            .from("registrations")
            .select("status")
            .eq("id", id)
            .maybeSingle();
        if (now) return res.status(200).json({ ok: true, status: now.status });
        if (fresh) await admin.auth.admin.deleteUser(userId).catch(() => {});
        const duplicate = insertError.code === "23505";
        return res.status(duplicate ? 409 : 500).json({
            ok: false,
            error: duplicate ? "already_submitted" : "server",
            message: insertError.message,
        });
    }

    return res.status(200).json({ ok: true, status: "pending" });
}
