# Ostoslista

(Formerly called Kauppalista; the repository, the Vercel project and the dev tool names below keep that name.)

A shopping list app for the user and their family. It must work on a computer, iPhone and Android (a PWA: plain HTML, CSS and JavaScript, no build step). The UI is in Finnish.

## Database: already connected, do not ask about it

The Supabase project is already chosen and connected. Never ask the user which database to use, for its URL, or for keys. Use these:

- URL: `https://bwlymjzograuoxloeuts.supabase.co`
- Publishable key (safe in browser code): `sb_publishable_0pyTRMIE5SqEMDcnPxMOcw__kbwO3y5`
- Both are already in `config.js` as `window.OSTOSLISTA = { url, key }`. Read them from there.
- Never use or ask for a `service_role` key.

## Database schema

The schema already exists and holds the family's real data; its history is in `supabase/migrations/`. Change it only with new migrations, never by dropping or recreating what is there. Use the Supabase MCP server `supabase-kauppalista` (configured in `.mcp.json` and scoped to this project): its migration tool for schema changes, and its other tools to check the result. Do not use any other Supabase connector, and do not create or pick another project. If the server asks the user to sign in, ask them to do it and then continue.

Always run database migrations directly: as soon as a schema change is written, apply it with the migration tool and check the result. Do not ask the user for permission first, and do not leave a migration for the user to run. The same goes for every other database change in this project: you may modify the database directly (schema, functions, and data such as removing test data you created) and check the result with the server's tools, without asking the user first. Also save each migration in `supabase/migrations/<version>_<name>.sql`, using the version the migration history gives it.

All tables have row level security with no policies, so they are closed to direct access from the browser. The app reaches the database with the publishable key alone, through `security definer` functions granted to `anon`, and only through them: `POST {url}/rest/v1/rpc/<name>`, sending the key in the `apikey` header, and `Authorization: Bearer <key>` only if the key starts with `eyJ`.

## Dev server: always running

The dev server is defined in `.claude/launch.json` (name `kauppalista`, a static server on http://127.0.0.1:8123). Open it in the browser pane at the start of every session, before anything else, without asking the user.

Open it with `preview_start` (name `kauppalista`) and show the preview pane. If the server is already running, still call `preview_start` (it reuses the server) and show the pane, so the user sees the app. Keep it running for the whole session.

## Test data: remove it without confirmations

The Supabase MCP server itself asks the user to confirm destructive SQL (`delete`, `drop`), and no Claude Code setting can turn that off. The user does not want those questions for test data, so:

- Never remove test data with SQL through the MCP server.
- Test with a separate test list code, and remove the test data through the app's own RPC functions over HTTP with the publishable key (for example `remove_item`, `remove_store`), from the browser or a script.
- Design the schema so that everything the app stores for a list can also be removed through its functions; do not add tables whose rows the app cannot remove.
- Use SQL through the MCP server only for schema changes and checks.

## Publishing: Vercel, already set up

Vercel publishes the site automatically from `main`: every push to `main` deploys it. Do not set up GitHub Pages or any other hosting, and do not ask the user about publishing. To check a deploy, read the Vercel commit status on GitHub (`gh api repos/<owner>/<repo>/commits/<sha>/statuses`).

## No demo resets here
 repository is the real app, not the demo. The demo and its rehearsals, with the tag `demo-start` and the steps for returning to the starting point, live in the separate repository `jvahanii/kauppalista-demo`, which has its own Supabase project. Never reset this repository, force-push `main` or drop anything in this database to return to a starting point.
