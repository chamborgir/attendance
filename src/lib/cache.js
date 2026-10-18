import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";

// Remembers the last data a page loaded, so coming back to the page (or reloading the tab)
// shows it at once while the page quietly fetches fresh data in the background.
//  - memory: survives switching pages
//  - sessionStorage: survives a reload of the tab, and is gone when the tab closes
const mem = new Map();
const PREFIX = "cache:";
const MAX_CHARS = 1_500_000; // very large lists stay in memory only

export function readCache(key) {
    if (mem.has(key)) return mem.get(key);
    try {
        const raw = sessionStorage.getItem(PREFIX + key);
        if (raw) {
            const value = JSON.parse(raw);
            mem.set(key, value);
            return value;
        }
    } catch {
        /* storage unavailable or unreadable: just load normally */
    }
    return undefined;
}

export function writeCache(key, value) {
    mem.set(key, value);
    try {
        const raw = JSON.stringify(value);
        if (raw.length <= MAX_CHARS) sessionStorage.setItem(PREFIX + key, raw);
        else sessionStorage.removeItem(PREFIX + key);
    } catch {
        /* quota or private mode: memory copy is enough */
    }
}

export function clearCache() {
    mem.clear();
    try {
        Object.keys(sessionStorage)
            .filter((k) => k.startsWith(PREFIX))
            .forEach((k) => sessionStorage.removeItem(k));
    } catch {
        /* ignore */
    }
}

// The cache holds people's details, so it is wiped whenever someone signs out.
supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") clearCache();
});

// Use instead of useState for data that a page loads: starts with the cached copy, if any,
// and saves every change. The page's normal load still runs and replaces it with fresh data.
export function useCachedState(key, initial) {
    const [value, setValue] = useState(() => {
        const hit = readCache(key);
        return hit === undefined ? initial : hit;
    });
    useEffect(() => {
        writeCache(key, value);
    }, [key, value]);
    const reset = useCallback(() => setValue(initial), []); // eslint-disable-line react-hooks/exhaustive-deps
    return [value, setValue, reset];
}
