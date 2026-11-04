-- Run this once in the Supabase SQL Editor to enable both registration options.
ALTER TABLE public.registrations
    ADD COLUMN IF NOT EXISTS registration_option text NOT NULL
    DEFAULT 'registration_fee';

ALTER TABLE public.registrations
    DROP CONSTRAINT IF EXISTS registrations_registration_option_check;

ALTER TABLE public.registrations
    ADD CONSTRAINT registrations_registration_option_check
    CHECK (registration_option IN ('registration_fee', 'merch_only'));

ALTER TABLE public.profiles
    ALTER COLUMN participant_no DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.my_registration_option()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT r.registration_option
    FROM public.registrations AS r
    WHERE r.user_id = auth.uid()
       OR lower(r.email) = lower(auth.jwt() ->> 'email')
    ORDER BY r.created_at DESC
    LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.my_registration_option() TO authenticated;

UPDATE public.profiles AS p
SET participant_no = NULL
WHERE p.participant_no IS NOT NULL
  AND EXISTS (
      SELECT 1
      FROM public.registrations AS r
      WHERE (r.user_id = p.id OR lower(r.email) = lower(p.email))
        AND r.registration_option = 'merch_only'
  );

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF coalesce(new.raw_user_meta_data->>'pending', 'false') = 'true' THEN
        RETURN new;
    END IF;

    INSERT INTO public.profiles (id, full_name, email)
    VALUES (
        new.id,
        coalesce(new.raw_user_meta_data->>'full_name', ''),
        new.email
    );
    RETURN new;
END;
$$;
