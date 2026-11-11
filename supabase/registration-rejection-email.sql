-- Run this once in the Supabase SQL Editor to save rejection messages and email status.
ALTER TABLE public.registrations
    ADD COLUMN IF NOT EXISTS rejection_reason text,
    ADD COLUMN IF NOT EXISTS rejection_email_sent_at timestamptz,
    ADD COLUMN IF NOT EXISTS rejection_email_error text;
