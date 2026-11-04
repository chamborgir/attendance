import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { LogIn, LogOut } from "lucide-react";
import { supabase } from "../supabase";
import { useAuth } from "../App.jsx";
import { cap, formatClock } from "../lib/table.jsx";
import EditProfile from "./EditProfile.jsx";

export default function Ticket() {
    const { profile } = useAuth();
    const [logs, setLogs] = useState([]);

    useEffect(() => {
        if (profile.merch_only) return undefined;
        let active = true;
        supabase
            .from("attendance_logs")
            .select("*")
            .eq("participant_id", profile.id)
            .order("scanned_at")
            .then(({ data }) => active && setLogs(data || []));

        const ch = supabase
            .channel("ticket-" + profile.id)
            .on(
                "postgres_changes",
                {
                    event: "INSERT",
                    schema: "public",
                    table: "attendance_logs",
                    filter: `participant_id=eq.${profile.id}`,
                },
                (p) =>
                    setLogs((prev) =>
                        prev.some((x) => x.id === p.new.id)
                            ? prev
                            : [...prev, p.new],
                    ),
            )
            .subscribe();

        return () => {
            active = false;
            supabase.removeChannel(ch);
        };
    }, [profile.id]);

    if (profile.merch_only)
        return (
            <div className="page narrow">
                <h1>Merch-only account</h1>
                <section className="card">
                    <p>
                        Your shirt order has been approved. This account does
                        not include event attendance.
                    </p>
                    <p>
                        Participant number: <strong>N/A</strong>
                    </p>
                    <p>
                        QR code: <strong>N/A</strong>
                    </p>
                    <p className="muted">
                        Shirt size: {profile.merch_size || "Not available"}
                    </p>
                </section>
            </div>
        );

    return (
        <div className="page narrow">
            <section className="ticket" aria-label="Your ticket">
                <div className="t-who">
                    <p className="t-name">{profile.full_name}</p>
                    {profile.school && (
                        <p className="t-school">{profile.school}</p>
                    )}
                </div>
                <div className="t-no">{profile.participant_no}</div>
                <div className="t-qr">
                    <QRCodeSVG value={profile.participant_no} size={240} />
                </div>
                <p className="t-hint">
                    Show this code at every time in and time out. Take a
                    screenshot to save time.
                </p>
            </section>

            <h2>Your attendance</h2>
            {logs.length === 0 ? (
                <p className="muted">
                    Nothing recorded yet. Entries appear here the moment you are
                    scanned.
                </p>
            ) : (
                <ul className="history">
                    {logs.map((l) => {
                        const Icon = l.action === "time_in" ? LogIn : LogOut;
                        return (
                            <li key={l.id}>
                                <span className="ic">
                                    <Icon size={18} aria-hidden="true" />
                                </span>
                                <span className="grow">
                                    {l.action === "time_in"
                                        ? "Time in"
                                        : "Time out"}
                                    <small>
                                        Day {l.event_day}, {cap(l.session)}
                                    </small>
                                </span>
                                <span className="muted">
                                    {formatClock(l.scanned_at)}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
