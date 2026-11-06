import { useCallback, useEffect, useRef, useState } from "react";
import { Scanner as QrScanner } from "@yudiel/react-qr-scanner";
import {
    Check,
    CircleAlert,
    CircleCheck,
    Lock,
    ScanLine,
    SlidersHorizontal,
    VideoOff,
} from "lucide-react";
import { supabase } from "../supabase";
import { useAuth } from "../App.jsx";
import { Modal, Notice, Segmented, useMediaQuery } from "../lib/ui.jsx";
import { cap } from "../lib/table.jsx";

const DAYS = [1, 2, 3].map((d) => ({ value: d, label: `Day ${d}` }));
const SESSIONS = [
    { value: "morning", label: "Morning" },
    { value: "afternoon", label: "Afternoon" },
];
const ACTIONS = [
    { value: "time_in", label: "Time in" },
    { value: "time_out", label: "Time out" },
];
const POWER = [
    { value: true, label: "On" },
    { value: false, label: "Off" },
];

export default function Scanner() {
    const { profile } = useAuth();
    const isAdmin = profile?.role === "admin";
    // the day, session and time in / out are shared: only an admin changes them, everyone's scanner follows
    const [settings, setSettings] = useState(null); // { event_day, session, action, scan_enabled }
    const [loadError, setLoadError] = useState("");
    const [cameraError, setCameraError] = useState("");
    const [saveError, setSaveError] = useState("");
    const [manual, setManual] = useState("");
    const [result, setResult] = useState(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [scanFlash, setScanFlash] = useState("");
    const phone = useMediaQuery("(max-width: 720px)");
    const last = useRef({ no: "", at: 0 });
    const flashTimer = useRef(null);
    const flash = (ok) => {
        const state = ok ? "ok" : "error";
        setScanFlash(state);
        if (flashTimer.current) clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => {
            setScanFlash(`${state}-fading`);
            flashTimer.current = setTimeout(() => {
                setScanFlash("");
                flashTimer.current = null;
            }, 250);
        }, 1500);
    };

    useEffect(
        () => () => {
            if (flashTimer.current) clearTimeout(flashTimer.current);
        },
        [],
    );

    const loadSettings = useCallback(async () => {
        const { data, error } = await supabase
            .from("scan_settings")
            .select("event_day, session, action, scan_enabled")
            .eq("id", 1)
            .maybeSingle();
        if (error || !data)
            setLoadError(
                "Could not load the scan settings. Check your connection and refresh.",
            );
        else {
            setSettings(data);
            setLoadError("");
        }
    }, []);

    useEffect(() => {
        const ch = supabase
            .channel("scan-settings-live")
            .on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "scan_settings" },
                (p) => {
                    setSettings({
                        event_day: p.new.event_day,
                        session: p.new.session,
                        action: p.new.action,
                        scan_enabled: p.new.scan_enabled,
                    });
                },
            )
            .subscribe((status) => {
                if (status === "SUBSCRIBED") loadSettings();
            }); // also catches changes missed while offline
        const onVisible = () => {
            if (document.visibilityState === "visible") loadSettings();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            supabase.removeChannel(ch);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [loadSettings]);

    const change = async (patch) => {
        const before = settings;
        setSettings({ ...settings, ...patch }); // shows at once, then the database confirms
        setSaveError("");
        const { error } = await supabase
            .from("scan_settings")
            .update(patch)
            .eq("id", 1);
        if (error) {
            setSettings(before);
            setSaveError("The change could not be saved. Please try again.");
        }
    };

    const enabled = settings ? settings.scan_enabled !== false : true;
    const summary =
        settings && !enabled
            ? "Scanner is off"
            : settings
              ? `Day ${settings.event_day}, ${cap(settings.session)}, ${settings.action === "time_in" ? "Time in" : "Time out"}`
              : "Loading…";

    const submit = async (no) => {
        // only the number is sent: the server adds the day, session and time in / out itself
        let out;
        try {
            const { data, error } = await supabase.rpc("record_scan", {
                p_no: no,
            });
            out = error
                ? {
                      ok: false,
                      error: error.message || "Could not record this scan",
                  }
                : data;
        } catch (e) {
            out = {
                ok: false,
                error: "No connection. This scan was not recorded, please scan again.",
            };
        }
        setResult({ ...out, stamp: Date.now() });
        flash(!!out?.ok);
        if (out?.ok) {
            try {
                navigator.vibrate?.(80);
            } catch {
                /* not supported */
            }
        }
    };

    const onScan = (codes) => {
        const no = codes?.[0]?.rawValue;
        if (!no || settingsOpen || !enabled) return; // don't record a scan while the settings are being changed
        if (!settings) {
            // say so, instead of silently ignoring the scan
            setResult({
                ok: false,
                error: "Scan settings are not loaded yet. Check the connection, then scan again.",
                stamp: Date.now(),
            });
            flash(false);
            loadSettings();
            return;
        }
        const now = Date.now();
        // ignore the same code being re-read within 3 seconds, but only under the same day, session and time in / out:
        // after the admin switches to "time out", the same person can be scanned straight away
        const key = `${no}|${settings.event_day}|${settings.session}|${settings.action}`;
        if (key === last.current.no && now - last.current.at < 3000) return;
        last.current = { no: key, at: now };
        submit(no);
    };

    return (
        <div
            className={`page narrow${scanFlash ? ` scan-flash-${scanFlash}` : ""}`}
        >
            <h1>Scan</h1>

            <div className="setting">
                <div className="setting-text">
                    <strong>{summary}</strong>
                    <span className="muted">
                        {!enabled
                            ? isAdmin
                                ? "Nobody can scan until you turn the scanner back on."
                                : "Scanning is paused by the organizers. It turns on here automatically."
                            : isAdmin
                              ? "Applies to every scanner, including all volunteers, until you change it."
                              : "Set by the organizers. It changes here automatically."}
                    </span>
                </div>
                {isAdmin ? (
                    <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        disabled={!settings}
                    >
                        <SlidersHorizontal size={18} aria-hidden="true" />
                        Change
                    </button>
                ) : (
                    <Lock size={18} aria-hidden="true" className="muted" />
                )}
            </div>

            {loadError && <Notice kind="error">{loadError}</Notice>}
            {cameraError && (
                <Notice kind="error">
                    Camera problem: {cameraError} Allow camera access for this
                    site, or use the number box below.
                </Notice>
            )}

            {enabled ? (
                <div className="camera">
                    <QrScanner
                        onScan={onScan}
                        onError={(e) =>
                            setCameraError(
                                e?.message || "The camera could not start.",
                            )
                        }
                        constraints={{ facingMode: "environment" }}
                        components={{ finder: false }}
                    />
                </div>
            ) : (
                <div className="camera camera-off" role="status">
                    <VideoOff size={28} aria-hidden="true" />
                    <strong>Scanner is off</strong>
                    <span>
                        {isAdmin
                            ? "Turn it on in Change to start scanning again."
                            : "Wait for the organizers to turn it on."}
                    </span>
                </div>
            )}

            <div
                key={result?.stamp}
                className={
                    "result " + (result ? (result.ok ? "ok" : "bad") : "")
                }
                role="status"
                aria-live="polite"
            >
                {!result && <ScanLine size={22} aria-hidden="true" />}
                {result?.ok && <CircleCheck size={24} aria-hidden="true" />}
                {result && !result.ok && (
                    <CircleAlert size={24} aria-hidden="true" />
                )}
                <div>
                    {!result && (
                        <span>
                            Point the camera at a participant's QR code.
                        </span>
                    )}
                    {result?.ok && (
                        <>
                            <strong>{result.name}</strong>
                            <span>
                                {result.no} recorded
                                {result.school ? `, ${result.school}` : ""}
                                {result.day
                                    ? ` · Day ${result.day}, ${cap(result.session)}, ${result.action === "time_in" ? "Time in" : "Time out"}`
                                    : ""}
                            </span>
                        </>
                    )}
                    {result && !result.ok && (
                        <>
                            <strong>{result.error}</strong>
                            {result.name && (
                                <span>
                                    {result.no} {result.name}
                                    {result.at && typeof result.at === "string"
                                        ? `, first recorded ${new Date(result.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}`
                                        : ""}
                                </span>
                            )}
                        </>
                    )}
                </div>
            </div>

            <form
                className="manual"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (manual.trim() && settings && enabled) submit(manual);
                    setManual("");
                }}
            >
                <input
                    placeholder="Number, e.g. P-0012"
                    aria-label="Participant number"
                    value={manual}
                    onChange={(e) => setManual(e.target.value)}
                />
                <button className="primary" disabled={!settings || !enabled}>
                    <Check size={18} aria-hidden="true" />
                    Record
                </button>
            </form>

            {isAdmin && settings && (
                <Modal
                    open={settingsOpen}
                    onClose={() => setSettingsOpen(false)}
                    sheet={phone}
                    title="Scan settings"
                    actions={
                        <button
                            type="button"
                            className="primary"
                            onClick={() => setSettingsOpen(false)}
                        >
                            Done
                        </button>
                    }
                >
                    <p className="muted">
                        These apply to every scanner right away, including all
                        volunteers.
                    </p>
                    <div className="sheet-fields">
                        <div className="field-group">
                            <p className="group-label">Scanner</p>
                            <Segmented
                                label="Scanner on or off"
                                value={enabled}
                                onChange={(v) => change({ scan_enabled: v })}
                                options={POWER}
                            />
                        </div>
                        <div className="field-group">
                            <p className="group-label">Day</p>
                            <Segmented
                                label="Day"
                                value={settings.event_day}
                                onChange={(v) => change({ event_day: v })}
                                options={DAYS}
                            />
                        </div>
                        <div className="field-group">
                            <p className="group-label">Session</p>
                            <Segmented
                                label="Session"
                                value={settings.session}
                                onChange={(v) => change({ session: v })}
                                options={SESSIONS}
                            />
                        </div>
                        <div className="field-group">
                            <p className="group-label">Time in or time out</p>
                            <Segmented
                                label="Time in or time out"
                                value={settings.action}
                                onChange={(v) => change({ action: v })}
                                options={ACTIONS}
                            />
                        </div>
                    </div>
                    {saveError && <Notice kind="error">{saveError}</Notice>}
                </Modal>
            )}
        </div>
    );
}
