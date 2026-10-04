import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "../supabase";
import { useAuth } from "../App.jsx";

const label = (l) =>
    `Day ${l.event_day}, ${l.session}, ${l.action === "time_in" ? "time in" : "time out"}`;

export default function Ticket() {
    const { profile } = useAuth();
    const [logs, setLogs] = useState([]);

    useEffect(() => {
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

    return (
        <div className="narrow pad center">
            <p className="muted">
                {profile.full_name}
                {profile.school ? `, ${profile.school}` : ""}
            </p>
            <div className="big-no">{profile.participant_no}</div>
            <div className="qr">
                <QRCodeSVG value={profile.participant_no} size={220} />
            </div>
            <p className="muted">
                Show this code at the entrance for every time in and time out.
            </p>

            <h2 className="left">Your attendance</h2>
            {logs.length === 0 ? (
                <p className="muted left">
                    Nothing recorded yet. Entries appear here as soon as you are
                    scanned.
                </p>
            ) : (
                <ul className="list left">
                    {logs.map((l) => (
                        <li key={l.id}>
                            <span>{label(l)}</span>
                            <span className="muted">
                                {new Date(l.scanned_at).toLocaleTimeString()}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
