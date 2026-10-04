import { useRef, useState } from "react";
import { Scanner as QrScanner } from "@yudiel/react-qr-scanner";
import { supabase } from "../supabase";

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
        <div className="narrow pad">
            <h1>Scan</h1>
            <div className="row">
                <select
                    value={day}
                    onChange={(e) => setDay(+e.target.value)}
                    aria-label="Day"
                >
                    {[1, 2, 3].map((d) => (
                        <option key={d} value={d}>
                            Day {d}
                        </option>
                    ))}
                </select>
                <select
                    value={session}
                    onChange={(e) => setSession(e.target.value)}
                    aria-label="Session"
                >
                    <option value="morning">Morning</option>
                    <option value="afternoon">Afternoon</option>
                </select>
                <select
                    value={action}
                    onChange={(e) => setAction(e.target.value)}
                    aria-label="Time in or time out"
                >
                    <option value="time_in">Time in</option>
                    <option value="time_out">Time out</option>
                </select>
            </div>

            <div className="camera">
                <QrScanner
                    onScan={onScan}
                    constraints={{ facingMode: "environment" }}
                />
            </div>

            <div
                className={
                    "result " + (result ? (result.ok ? "ok" : "bad") : "")
                }
            >
                {!result && (
                    <span>Point the camera at a participant's QR code.</span>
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

            <form
                className="row"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (manual.trim()) submit(manual);
                    setManual("");
                }}
            >
                <input
                    placeholder="Type a participant number, e.g. P-0012"
                    value={manual}
                    onChange={(e) => setManual(e.target.value)}
                />
                <button className="primary">Record</button>
            </form>
        </div>
    );
}
