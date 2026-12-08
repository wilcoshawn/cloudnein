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
- `src/data/` the backend (Google or demo), CloudNein-only storage, and the sync hook.
- `src/ui/` the columns and task rows.

## Tests

```bash
npm test
```

## Current limits

- Sign-in uses a short-lived browser token (about an hour). The server step moves tokens to a
  server function (Supabase) so you stay signed in.
- Google nests one level only. Deeper tasks are stored in Google under their top-level task,
  and CloudNein remembers the true parent. For now that memory is saved in this browser
  (`src/data/deepStore.ts`); the server step moves it to the CloudNein database.
- Changes show at once and are sent to Google in order. If Google refuses one, the list
  reloads from Google and a message says so.
