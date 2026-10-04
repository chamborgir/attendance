import { useRef, useState } from "react";
import { Scanner as QrScanner } from "@yudiel/react-qr-scanner";
import { Check, CircleAlert, CircleCheck, ScanLine } from "lucide-react";
import { supabase } from "../supabase";
import { Segmented } from "../lib/ui.jsx";

const DAYS = [1, 2, 3].map((d) => ({ value: d, label: `Day ${d}` }));
const SESSIONS = [
    { value: "morning", label: "Morning" },
    { value: "afternoon", label: "Afternoon" },
];
const ACTIONS = [
    { value: "time_in", label: "Time in" },
    { value: "time_out", label: "Time out" },
];

export default function Scanner() {
    const [day, setDay] = useState(1);
    const [session, setSession] = useState("morning");
    const [action, setAction] = useState("time_in");
    const [manual, setManual] = useState("");
    const [result, setResult] = useState(null);
    const last = useRef({ no: "", at: 0 });

    const submit = async (no) => {
        const { data, error } = await supabase.rpc("record_scan", {
            p_no: no,
            p_day: day,
            p_session: session,
            p_action: action,
        });
        setResult(error ? { ok: false, error: error.message } : data);
    };

    const onScan = (codes) => {
        const no = codes?.[0]?.rawValue;
        if (!no) return;
        const now = Date.now();
        // ignore the same code being re-read within 3 seconds
        if (no === last.current.no && now - last.current.at < 3000) return;
        last.current = { no, at: now };
        submit(no);
    };

    return (
        <div className="page narrow">
            <h1>Scan</h1>

            <div className="controls">
                <Segmented
                    label="Day"
                    value={day}
                    onChange={setDay}
                    options={DAYS}
                />
                <Segmented
                    label="Session"
                    value={session}
                    onChange={setSession}
                    options={SESSIONS}
                />
                <Segmented
                    label="Time in or time out"
                    value={action}
                    onChange={setAction}
                    options={ACTIONS}
                />
            </div>

            <div className="camera">
                <QrScanner
                    onScan={onScan}
                    constraints={{ facingMode: "environment" }}
                    components={{ finder: false }}
                />
            </div>

            <div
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
                            </span>
                        </>
                    )}
                    {result && !result.ok && (
                        <>
                            <strong>{result.error}</strong>
                            {result.name && (
                                <span>
                                    {result.no} {result.name}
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
                    if (manual.trim()) submit(manual);
                    setManual("");
                }}
            >
                <input
                    placeholder="Number, e.g. P-0012"
                    aria-label="Participant number"
                    value={manual}
                    onChange={(e) => setManual(e.target.value)}
                />
                <button className="primary">
                    <Check size={18} aria-hidden="true" />
                    Record
                </button>
            </form>
        </div>
    );
}
