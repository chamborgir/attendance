-- Allow unauthenticated registrations to upload only their payment proofs.
-- The bucket remains private; this grants no read, update, or delete access.
DROP POLICY IF EXISTS "public can upload registration proofs" ON storage.objects;

CREATE POLICY "public can upload registration proofs"
    ON storage.objects
    FOR INSERT
    TO anon
    WITH CHECK (
        bucket_id = 'payment-proofs'
        AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-size-fee)?[.](webp|jpg)$'
    );
