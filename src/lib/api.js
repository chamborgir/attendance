import { supabase } from "../supabase";

// Calls one of our server functions in /api as the signed-in user.
export async function callApi(endpoint, payload) {
    const {
        data: { session },
    } = await supabase.auth.getSession();
    const res = await fetch(`/api/${endpoint}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (!json) {
        throw new Error(
            "Could not reach the server. Check that SUPABASE_SERVICE_ROLE_KEY is set (in .env locally, or in Vercel) and restart the dev server.",
        );
    }
    if (!res.ok) throw new Error(json.error || "Request failed");
    return json;
}
