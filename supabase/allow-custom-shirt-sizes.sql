-- Run this once in the Supabase SQL Editor to allow 4XL+ shirt sizes.
DO $$
DECLARE
    c record;
BEGIN
    FOR c IN
        SELECT conrelid::regclass AS table_name, conname
        FROM pg_constraint
        WHERE contype = 'c'
          AND conrelid IN ('public.registrations'::regclass, 'public.profiles'::regclass)
          AND pg_get_constraintdef(oid) ILIKE '%merch_size%'
          AND pg_get_constraintdef(oid) ILIKE '%3XL%'
    LOOP
        EXECUTE format(
            'ALTER TABLE %s DROP CONSTRAINT %I',
            c.table_name,
            c.conname
        );
    END LOOP;
END
$$;

ALTER TABLE public.registrations
    ADD CONSTRAINT registrations_merch_size_check
    CHECK (
        merch_size IS NULL
        OR merch_size IN ('XS', 'S', 'M', 'L', 'XL', '2XL', '3XL')
        OR merch_size ~ '^([4-9]|[1-9][0-9]+)XL$'
    );

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_merch_size_check
    CHECK (
        merch_size IS NULL
        OR merch_size IN ('XS', 'S', 'M', 'L', 'XL', '2XL', '3XL')
        OR merch_size ~ '^([4-9]|[1-9][0-9]+)XL$'
    );

DROP FUNCTION IF EXISTS public.submit_profile_changes(text, text, text, text);

CREATE OR REPLACE FUNCTION public.submit_profile_changes(
    p_name text,
    p_merch_size text,
    p_merch_proof text,
    p_proof text,
    p_size_fee_proof text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    r registrations;
    pr profiles;
    pend jsonb := '{}'::jsonb;
    applied text[] := '{}';
    v_name text := nullif(trim(coalesce(p_name, '')), '');
    v_size text := CASE
        WHEN p_merch_size IS NULL THEN NULL
        ELSE upper(trim(p_merch_size))
    END;
    v_file text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$';
BEGIN
    IF my_role() <> 'participant' THEN
        RETURN json_build_object('ok', false, 'error', 'not_allowed');
    END IF;

    IF (p_name IS NOT NULL AND (v_name IS NULL OR length(v_name) > 120))
       OR (
           p_merch_size IS NOT NULL
           AND v_size !~ '^(XS|S|M|L|XL|2XL|3XL|([4-9]|[1-9][0-9]+)XL)$'
       )
       OR (p_merch_proof IS NOT NULL AND p_merch_proof !~ v_file)
       OR (p_proof IS NOT NULL AND p_proof !~ v_file)
       OR (p_size_fee_proof IS NOT NULL AND p_size_fee_proof !~ v_file) THEN
        RETURN json_build_object('ok', false, 'error', 'invalid');
    END IF;

    SELECT * INTO pr FROM profiles WHERE id = auth.uid();
    SELECT * INTO r FROM registrations WHERE user_id = auth.uid();
    IF NOT FOUND THEN
        RETURN json_build_object('ok', false, 'error', 'no_registration');
    END IF;

    IF v_size IS NOT NULL
       AND v_size IS DISTINCT FROM r.merch_size
       AND v_size ~ '^(3XL|([4-9]|[1-9][0-9]+)XL)$'
       AND p_size_fee_proof IS NULL THEN
        RETURN json_build_object('ok', false, 'error', 'size_fee_proof_required');
    END IF;

    IF p_size_fee_proof IS NOT NULL
       AND (
           v_size IS NULL
           OR v_size IS NOT DISTINCT FROM r.merch_size
           OR v_size !~ '^(3XL|([4-9]|[1-9][0-9]+)XL)$'
       ) THEN
        RETURN json_build_object('ok', false, 'error', 'invalid');
    END IF;

    IF v_name IS NOT NULL AND v_name <> pr.full_name THEN
        pend := pend || jsonb_build_object('full_name', v_name);
    END IF;

    IF v_size IS NOT NULL THEN
        IF r.merch_size IS NULL THEN
            UPDATE registrations SET merch_size = v_size WHERE id = r.id;
            UPDATE profiles SET merch_size = v_size WHERE id = auth.uid();
            applied := applied || 'merch_size';
        ELSIF r.merch_size <> v_size THEN
            pend := pend || jsonb_build_object('merch_size', v_size);
        END IF;
    END IF;

    IF p_merch_proof IS NOT NULL THEN
        IF r.merch_proof_path IS NULL THEN
            IF coalesce(r.merch_size, v_size) IS NULL THEN
                RETURN json_build_object('ok', false, 'error', 'size_required');
            END IF;
            UPDATE registrations
            SET merch_proof_path = p_merch_proof
            WHERE id = r.id;
            applied := applied || 'merch_proof_path';
        ELSE
            pend := pend || jsonb_build_object('merch_proof_path', p_merch_proof);
        END IF;
    END IF;

    IF p_size_fee_proof IS NOT NULL THEN
        IF r.merch_size IS NULL THEN
            UPDATE registrations
            SET size_fee_proof_path = p_size_fee_proof
            WHERE id = r.id;
            applied := applied || 'size_fee_proof_path';
        ELSE
            pend := pend || jsonb_build_object(
                'size_fee_proof_path',
                p_size_fee_proof
            );
        END IF;
    END IF;

    IF p_proof IS NOT NULL THEN
        pend := pend || jsonb_build_object('proof_path', p_proof);
    END IF;

    IF pend <> '{}'::jsonb THEN
        INSERT INTO change_requests (user_id, kind, payload)
        VALUES (auth.uid(), 'profile_change', pend)
        ON CONFLICT (user_id, kind) WHERE status = 'pending'
        DO UPDATE
        SET payload = change_requests.payload || excluded.payload,
            created_at = now();
    END IF;

    RETURN json_build_object(
        'ok', true,
        'applied', applied,
        'requested', array(SELECT jsonb_object_keys(pend))
    );
END
$function$;

-- Keep older clients working; 3XL+ changes without the new receipt are rejected.
CREATE OR REPLACE FUNCTION public.submit_profile_changes(
    p_name text,
    p_merch_size text,
    p_merch_proof text,
    p_proof text
)
RETURNS json
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT public.submit_profile_changes(
        p_name,
        p_merch_size,
        p_merch_proof,
        p_proof,
        NULL
    );
$function$;
