# CloudNein ToDo

A calm three-column task manager (Today, This Week, Master List) on top of Google Tasks.
Milestones 1 and 2 of the build spec are in: sign in with Google, see your Master List with
nesting, % complete and rolled-up due dates, tick tasks, add tasks and rename them, with
changes syncing both ways.

## Using it

| Do this | To |
| --- | --- |
| Click a checkbox | Tick a task. Ticking a parent ticks everything nested in it. |
| Start typing anywhere | Add a task at the bottom of the Master List |
| cmd+N or cmd+Enter | Add a task right below the selected one, at the same level |
| Double-click a title | Rename it. Enter saves, Escape cancels. |
| Click a parent | Open it (and close the one that was open) |
| Click a list's name | Bring that list to the centre |

Browsers keep cmd+N for "new window", so in a browser use cmd+Enter. cmd+N will work in the Mac app.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no Google Client ID set, the app runs on demo data.

## Connect your Google Tasks (cloud setup)

Supabase signs people in with Google, keeps each person's Google access on the server,
and stores CloudNein-only data (deeper nesting) so it follows you across devices.

1. **Supabase project:** create one (Canada Central), then run the database setup:
   `supabase link --project-ref <ref>` and `supabase db push`
   (it applies `supabase/migrations/`).
2. **Google Cloud:** enable the **Google Tasks API**. Set up the OAuth consent screen
   (External, Testing) with the scope `.../auth/tasks` and add yourself as a test user.
   Create an **OAuth client ID** (Web application) with this authorized redirect URI:
   `https://<ref>.supabase.co/auth/v1/callback`.
3. **Supabase Google sign-in:** Authentication > Sign In / Providers > Google: turn it on and
   paste the Google client ID and secret. Under Authentication > URL Configuration, add
   `http://localhost:5173` to the redirect URLs (and your live address later).
4. **Server function:**
   `supabase secrets set GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=...`, then
   `supabase functions deploy tasks`.
5. **App:** copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (Project Settings > API). Restart `npm run dev`.

Without Supabase you can still connect Google directly by setting only
`VITE_GOOGLE_CLIENT_ID` (sign-in lasts an hour; nesting is saved in that browser only).

## Layout

- `src/core/` task rules with no UI code (tree, % complete, due dates, expand rule). Reused later by the Mac and iPhone apps.
- `src/google/` sign-in and the Tasks API.
- `src/data/` the backends (cloud, browser-only, demo), CloudNein-only storage, and the sync hook.
- `src/supabase/` the Supabase connection and Google sign-in.
- `supabase/` database setup (`migrations/`) and the `tasks` server function that holds Google tokens.
- `src/ui/` the columns and task rows.

## Tests

```bash
npm test
```

## How the cloud setup keeps things safe

- Google refresh tokens live in the `google_tokens` table, which browsers can't read
  (row level security with no policies). Only the `tasks` server function uses them.
- Each person's nesting data in `deep_parents` is visible only to them.
- Changes show at once and are sent to Google in order. If Google refuses one, the list
  reloads from Google and a message says so.
