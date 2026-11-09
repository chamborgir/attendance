# Event Attendance

React + Supabase + Vercel. QR codes encode each participant's number (e.g. P-0042).

## Setup
1. Create a Supabase project, then run `supabase/schema.sql` in the SQL Editor.
2. Run `supabase/allow-custom-shirt-sizes.sql`, `supabase/registration-options.sql`, `supabase/merch-items.sql`, `supabase/size-fee-proof.sql`, `supabase/registration-proof-upload.sql`, and `supabase/random-participant-numbers.sql` in the SQL Editor. Registration options and merch-only item choices are stored on `registrations`; no `profiles.merch_only` column is required.
3. Auth settings: turn off "Confirm email" (or set up custom SMTP) and raise the auth rate limits for registration day.
4. `cp .env.example .env` and fill in your project URL and anon key.
5. `npm install && npm run dev`
6. Register once in the app, then in the SQL Editor:
   `update profiles set role = 'admin' where email = 'you@example.com';`
   Set `role = 'staff'` for scanner volunteers.

## Deploy
Push to GitHub, import into Vercel, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.
