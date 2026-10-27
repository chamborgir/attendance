import { supabase } from "../supabase";

// Calls one of our /api/... server functions as the signed-in person.
// Accepts "registrations" or "/api/registrations". If the sign-in token was refused (it can go stale
// when a tab has been open for a long time), it refreshes the session once and tries again.
export async function callApi(endpoint, payload) {
    const url = endpoint.startsWith("/") ? endpoint : `/api/${endpoint}`;

    const send = async (token) => {
        const res = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => null);
        return { res, json };
    };

    let {
        data: { session },
    } = await supabase.auth.getSession();
    let { res, json } = await send(session?.access_token);

    if (res.status === 401) {
        const { data } = await supabase.auth.refreshSession();
        if (data?.session?.access_token) {
            ({ res, json } = await send(data.session.access_token));
        } else {
            // the login was ended on the server (signed out elsewhere, or sessions were cleared):
            // this browser's copy is dead, so clear it and the app returns to the sign-in page
            await supabase.auth.signOut({ scope: "local" }).catch(() => {});
            throw new Error("Your login has ended. Please sign in again.");
        }
    }

    if (!json)
        throw new Error(
            "The server could not be reached. Check that SUPABASE_SERVICE_ROLE_KEY is set and restart the dev server.",
        );
    if (res.status === 401)
        throw new Error(
            `Your session could not be verified (${json.detail || json.error}). Sign out, sign in again, then retry.`,
        );
    if (!res.ok) throw new Error(json.error || "Request failed");
    return json;
}
