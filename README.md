# CloudNein ToDo

A calm three-column task manager (Today, This Week, Master List) on top of Google Tasks.
This is milestone 1 of the build spec: sign in with Google and see your Master List
read-only, with nesting, % complete and rolled-up due dates.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no Google Client ID set, the app runs on demo data.

## Connect your Google Tasks

1. In Google Cloud Console, create a project and enable the **Google Tasks API**.
2. Set up the OAuth consent screen (External, Testing) and add yourself as a test user.
3. Create an **OAuth client ID** of type **Web application**. Add `http://localhost:5173`
   under *Authorized JavaScript origins*.
4. Copy `.env.example` to `.env.local` and paste the Client ID into `VITE_GOOGLE_CLIENT_ID`.
5. Restart `npm run dev` and sign in.

## Layout

- `src/core/` task rules with no UI code (tree, % complete, due dates, expand rule). Reused later by the Mac and iPhone apps.
- `src/google/` sign-in and the Tasks API.
- `src/ui/` the columns and task rows.

## Tests

```bash
npm test
```

## Milestone 1 notes

- Sign-in uses a short-lived browser token with read-only access. Milestone 2 moves tokens
  to a server function (Supabase) when the app starts writing to Google.
- Nesting deeper than one level needs CloudNein's own database (milestone 2). Until then,
  real Google data shows one level of nesting; the demo data shows the full depth.
