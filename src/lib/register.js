import { supabase } from "../supabase";

const SAVED = "registration"; // { id, email } of the last submitted application
const DRAFT = "registration-draft"; // { email, id, merchId } so a retry reuses the same ids
export const BUCKET = "payment-proofs";
export const MERCH_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];

const read = (key) => {
    try {
        return JSON.parse(localStorage.getItem(key));
    } catch {
        return null;
    }
};
const write = (key, value) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* storage unavailable */
    }
};
// remembers that this browser has an account, so the first page is "Sign in" and not "Register"
export const hasAccount = () => read("has-account") === true;
export const markHasAccount = () => write("has-account", true);
export const savedRegistration = () => read(SAVED);
export const clearSavedRegistration = () => {
    try {
        localStorage.removeItem(SAVED);
        localStorage.removeItem(DRAFT);
    } catch {
        /* storage unavailable */
    }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retries only temporary trouble (no connection, busy server). The random part spreads
// out hundreds of phones that all failed at the same moment, so they do not retry together.
async function retry(fn, tries = 4, base = 800) {
    for (let i = 0; ; i += 1) {
        try {
            return await fn();
        } catch (e) {
            if (e.fatal || i === tries - 1) throw e;
            await sleep(base * 2 ** i + Math.random() * 500);
        }
    }
}

const isClientError = (e) => {
    const code = Number(e?.statusCode || e?.status);
    return code >= 400 && code < 500 && code !== 408 && code !== 429;
};

const MESSAGES = {
    invalid:
        "Some details are missing or not valid. Please check the form (the password needs at least 8 characters).",
    already_registered: "This email already has an account. Sign in instead.",
    already_submitted:
        "This email already has a registration waiting for review.",
};

export async function getRegistrationStatus(id) {
    const { data, error } = await supabase.rpc("registration_status", {
        p_id: id,
    });
    if (error) throw error;
    return data?.status || "none";
}

// uploads one receipt image; an "already exists" answer means an earlier attempt got through
export async function uploadReceipt(path, blob) {
    await retry(async () => {
        const { error } = await supabase.storage
            .from(BUCKET)
            .upload(path, blob, {
                contentType: blob.type,
                upsert: false,
                cacheControl: "3600",
            });
        if (error && !/already exists|duplicate/i.test(error.message || "")) {
            if (isClientError(error)) error.fatal = true;
            throw error;
        }
    });
}

// proof: { blob, ext } from compressImage. merchSize + merchProof (same shape) are optional and go together.
// onStep('upload' | 'save') drives the progress text.
export async function submitRegistration(
    {
        name,
        school,
        participantType,
        email,
        password,
        proof,
        merchSize,
        merchProof,
    },
    onStep = () => {},
) {
    const cleanEmail = email.trim().toLowerCase();
    const draft = read(DRAFT);
    const same = draft?.email === cleanEmail && draft?.id;
    const id = same ? draft.id : crypto.randomUUID();
    const merchId = same && draft.merchId ? draft.merchId : crypto.randomUUID();
    write(DRAFT, { email: cleanEmail, id, merchId });
    const path = `${id}.${proof.ext}`;
    const merchPath = merchProof ? `${merchId}.${merchProof.ext}` : null;

    onStep("upload");
    await uploadReceipt(path, proof.blob);
    if (merchPath) await uploadReceipt(merchPath, merchProof.blob);

    // our server function creates the (inactive) account and saves the application
    onStep("save");
    const result = await retry(async () => {
        let res;
        try {
            res = await fetch("/api/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id,
                    name,
                    school,
                    participantType,
                    email: cleanEmail,
                    password,
                    proof: path,
                }),
            });
        } catch {
            throw new Error("No connection"); // temporary, so it is tried again
        }
        const json = await res.json().catch(() => null);
        if (res.ok && json?.ok) return json;
        const err = new Error(
            MESSAGES[json?.error] || "Your registration could not be saved.",
        );
        err.code = MESSAGES[json?.error] ? json.error : undefined;
        // a refusal (bad details, email taken) will not change by trying again; a busy server will
        if (res.status < 500 && res.status !== 408 && res.status !== 429)
            err.fatal = true;
        throw err;
    });

    // the shirt: saved right after the registration. Tapping the button again repeats only what is missing.
    if (merchSize && merchPath) {
        await retry(async () => {
            let res;
            try {
                res = await fetch("/api/merch", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        id,
                        size: merchSize,
                        proof: merchPath,
                    }),
                });
            } catch {
                throw new Error("No connection");
            }
            const json = await res.json().catch(() => null);
            if (res.ok && json?.ok) return json;
            const err = new Error("Your shirt order could not be saved.");
            if (res.status < 500 && res.status !== 408 && res.status !== 429)
                err.fatal = true;
            throw err;
        });
    }

    write(SAVED, { id, email: cleanEmail });
    return { id, status: result.status };
}
