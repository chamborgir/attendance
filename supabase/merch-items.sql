-- Run this once in the Supabase SQL Editor to save merch-only shirt/lanyard choices.
ALTER TABLE public.registrations
    ADD COLUMN IF NOT EXISTS merch_items text[];

ALTER TABLE public.registrations
    ADD COLUMN IF NOT EXISTS merch_order jsonb;

ALTER TABLE public.registrations
    DROP CONSTRAINT IF EXISTS registrations_merch_order_check;

ALTER TABLE public.registrations
    ADD CONSTRAINT registrations_merch_order_check
    CHECK (
        merch_order IS NULL
        OR jsonb_typeof(merch_order) = 'array'
    );

UPDATE public.registrations
SET merch_items = CASE
    WHEN registration_option = 'merch_only' THEN ARRAY['shirt']::text[]
    ELSE ARRAY['shirt', 'lanyard']::text[]
END
WHERE merch_items IS NULL;

ALTER TABLE public.registrations
    ALTER COLUMN merch_items SET DEFAULT ARRAY['shirt', 'lanyard']::text[],
    ALTER COLUMN merch_items SET NOT NULL;

ALTER TABLE public.registrations
    DROP CONSTRAINT IF EXISTS registrations_merch_items_check;

ALTER TABLE public.registrations
    ADD CONSTRAINT registrations_merch_items_check
    CHECK (
        cardinality(merch_items) BETWEEN 1 AND 2
        AND merch_items <@ ARRAY['shirt', 'lanyard']::text[]
    );
