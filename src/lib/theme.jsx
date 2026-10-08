import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const KEY = "theme";
const saved = () => {
    try {
        return localStorage.getItem(KEY);
    } catch {
        return null;
    }
};
const systemDark = () =>
    !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
const currentTheme = () =>
    document.documentElement.dataset.theme || (systemDark() ? "dark" : "light");

function paint(theme) {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta)
        meta.setAttribute("content", theme === "dark" ? "#232427" : "#ffffff");
}

// Sun/moon button. variant "nav" sits in the menu, "float" sits in a corner on the sign-in pages.
export function ThemeToggle({ variant = "nav" }) {
    const [theme, setTheme] = useState(currentTheme);

    // until the person chooses, follow the device setting when it changes
    useEffect(() => {
        const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
        if (!mq) return undefined;
        const onChange = () => {
            if (!saved()) setTheme(currentTheme());
        };
        mq.addEventListener("change", onChange);
        return () => mq.removeEventListener("change", onChange);
    }, []);
    useEffect(() => {
        paint(theme);
    }, [theme]);

    const next = theme === "dark" ? "light" : "dark";
    const toggle = () => {
        try {
            localStorage.setItem(KEY, next);
        } catch {
            /* storage unavailable */
        }
        setTheme(next);
    };
    const Icon = theme === "dark" ? Sun : Moon;
    const label =
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

    if (variant === "float") {
        return (
            <button
                type="button"
                className="icon-btn theme-float"
                onClick={toggle}
                aria-label={label}
                title={label}
            >
                <Icon size={18} aria-hidden="true" />
            </button>
        );
    }
    return (
        <button
            type="button"
            className="nav-out"
            onClick={toggle}
            aria-label={label}
        >
            <Icon size={18} aria-hidden="true" />
            {theme === "dark" ? "Light mode" : "Dark mode"}
        </button>
    );
}
