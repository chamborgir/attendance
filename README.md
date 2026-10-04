# Event Attendance

React + Supabase + Vercel. QR codes encode each participant's number (e.g. P-0042).

## Setup
1. Create a Supabase project, then run `supabase/schema.sql` in the SQL Editor.
2. Auth settings: turn off "Confirm email" (or set up custom SMTP) and raise the auth rate limits for registration day.
3. `cp .env.example .env` and fill in your project URL and anon key.
4. `npm install && npm run dev`
5. Register once in the app, then in the SQL Editor:
   `update profiles set role = 'admin' where email = 'you@example.com';`
   Set `role = 'staff'` for scanner volunteers.

## Deploy
Push to GitHub, import into Vercel, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.
