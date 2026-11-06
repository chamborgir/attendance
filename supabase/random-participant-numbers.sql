-- Randomly assign unused P-#### numbers to new participants.
-- Existing participant numbers are not changed.
CREATE OR REPLACE FUNCTION public.next_participant_no()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    candidate text;
BEGIN
    PERFORM pg_advisory_xact_lock(
        hashtext('public.profiles.participant_no')
    );

    IF (
        SELECT count(*)
        FROM public.profiles
        WHERE participant_no ~ '^P-[0-9]{4}$'
          AND substring(participant_no FROM 3)::integer BETWEEN 1 AND 9999
    ) >= 9999 THEN
        RAISE EXCEPTION 'No four-digit participant numbers are available';
    END IF;

    LOOP
        candidate := 'P-' || lpad(
            (floor(random() * 9999)::integer + 1)::text,
            4,
            '0'
        );
        EXIT WHEN NOT EXISTS (
            SELECT 1
            FROM public.profiles
            WHERE participant_no = candidate
        );
    END LOOP;

    RETURN candidate;
END;
$$;

ALTER TABLE public.profiles
    ALTER COLUMN participant_no SET DEFAULT public.next_participant_no();
