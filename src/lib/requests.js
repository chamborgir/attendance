import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";

// Number of items waiting for an admin in a table, kept live for the navbar badges.
// table: 'password_requests' (default) or 'registrations'
export function usePendingCount(enabled, table = "password_requests") {
    const [count, setCount] = useState(0);

    const refresh = useCallback(async () => {
        const { count: c } = await supabase
            .from(table)
            .select("id", { count: "exact", head: true })
            .eq("status", "pending");
        setCount(c || 0);
    }, [table]);

    useEffect(() => {
        if (!enabled) return undefined;
        refresh();
        // a burst of sign-ups should cause one recount, not hundreds
        let timer;
        const soon = () => {
            clearTimeout(timer);
            timer = setTimeout(refresh, 600);
        };
        const ch = supabase
            .channel(`pending-${table}`)
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table },
                soon,
            )
            .subscribe();
        return () => {
            clearTimeout(timer);
            supabase.removeChannel(ch);
        };
    }, [enabled, refresh, table]);

    return count;
}
