# CloudNein ToDo

A calm three-column task manager (Today, This Week, Master List) on top of Google Tasks.
Milestones 1 to 3 of the build spec are in: sign in with Google; see your Master List with
nesting, % complete and rolled-up due dates; tick, add and rename tasks with two-way sync;
and plan with Today and This Week.

## How Today and This Week work

- A task due today appears in Today; a task due this week (Monday to Sunday) appears in This Week.
- Drag a task from Master to This Week, or from This Week to Today. It stays where it came from.
  Dragging from Master straight to Today adds it to This Week too.
- Dragging a parent brings its children along.
- This Week groups tasks from the same top-level parent under that parent's name.
- Today sorts the most urgent first and tasks with no date last. A child task on its own shows
  its parent's name under its title.
- Ticked tasks fade and sink to the bottom. They leave This Week after Sunday.
- At midnight Today starts fresh. Open tasks from yesterday's Today stay in This Week.
- Hover a task at the top of Today or This Week and click × to take it out of that list only.

## Using it

| Do this | To |
| --- | --- |
| Swipe right on a task (two fingers on a trackpad, or a finger on touch) | Tick or untick it |
| Swipe left all the way, or press Delete | Delete it. A task with nested tasks asks first. Undo (or cmd+Z) for 5 seconds. |
| Lock (key) in the info panel | Protect a task from deleting until you unlock it |
| Space / arrows / Tab / Shift+Tab / cmd+I / Esc | Tick, move around and open branches, nest, un-nest, open the info panel, clear the selection. The Shortcuts button lists them all. |
| Less motion button | Calmer animations (also follows the Mac's Reduce motion setting) |
| Click a checkbox | Tick a task. Ticking a parent ticks everything nested in it. |
| Start typing anywhere | Add a task: nested beneath the selected task, or at the bottom of the last list you clicked |
| Pull down over a task (two fingers on a trackpad). In a scrolled list, rest the pointer on the task for a moment first. | Add a new task right above it, at the same level |
| cmd+N or cmd+Enter | Add a task nested beneath the selected one |
| Gear (bottom right) | Shortcuts, Sound on or off, Less motion |
| Your initials (bottom right) | Your name and sign out, plus a background colour and a typeface |
| Double-click a title | Rename it. Enter saves, Escape cancels. |
| Click a parent | Open it (and close the one that was open) |
| Click a list's name | Bring that list to the centre |
| Drag a task onto Today or This Week | Add it to that list |
| Drag a task onto the top or bottom edge of another | Move it above or below. In Today and This Week this saves your own order; new arrivals still slot in by due date. |
| Select a task, then click (i) | Open its panel: details and due date (saved to Google), colour, links, images and comments (kept by CloudNein). Drop or paste pictures onto the panel. A colour carries down the branch, darker each level. |
| Drag a task onto the middle of another | Nest it inside (any depth; Google keeps one level, CloudNein keeps the rest) |
| Hover and click × (Today, This Week) | Take a task out of that list |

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
- Each person's nesting (`deep_parents`) and Today / This Week lists (`list_entries`) are visible only to them.
- Changes show at once and are sent to Google in order. If Google refuses one, the list
  reloads from Google and a message says so.

## Connect Claude and ChatGPT (MCP connector)

CloudNein runs an MCP server at `https://<ref>.supabase.co/functions/v1/mcp`
(deploy with `supabase functions deploy mcp --no-verify-jwt`). Its tools are
list_tasks, add_task, update_task and delete_task. Locked tasks can't be deleted.

Clients sign in with OAuth 2.1 through Supabase Auth:

1. In Supabase: Authentication > OAuth Server. Turn it on, allow dynamic client
   registration, and set the authorization path to `/oauth/consent`.
2. The Site URL (Authentication > URL Configuration) must be CloudNein's live
   address, and `<live address>/oauth/consent**` must be in the redirect URLs.
3. In Claude: Settings > Connectors > Add custom connector, paste the MCP URL.
   In ChatGPT: Settings > Apps & Connectors > Advanced > Developer mode, then
   create a connector with the MCP URL and OAuth.
