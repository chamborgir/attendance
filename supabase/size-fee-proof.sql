-- Run this once in the Supabase SQL Editor to store 3XL+ size-fee receipts.
ALTER TABLE public.registrations
    ADD COLUMN IF NOT EXISTS size_fee_proof_path text;
