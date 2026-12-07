# Ostoslista

(Formerly called Kauppalista; the repository, the Vercel project and the dev tool names below keep that name.)

A shopping list app for the user and their family. It must work on a computer, iPhone and Android (a PWA: plain HTML, CSS and JavaScript, no build step). The UI is in Finnish.

## Database: already connected, do not ask about it

The Supabase project is already chosen and connected. Never ask the user which database to use, for its URL, or for keys. Use these:

- URL: `https://bwlymjzograuoxloeuts.supabase.co`
- Publishable key (safe in browser code): `sb_publishable_0pyTRMIE5SqEMDcnPxMOcw__kbwO3y5`
- Both are already in `config.js` as `window.OSTOSLISTA = { url, key }`. Read them from there.
- Never use or ask for a `service_role` key.

## Database schema: you create it

At the starting point the database is empty: no tables and no functions. Create the schema yourself with the Supabase MCP server `supabase-kauppalista` (configured in `.mcp.json` and scoped to this project): use its migration tool for the schema, and its other tools to check the result. Do not use any other Supabase connector, and do not create or pick another project. If the server asks the user to sign in, ask them to do it and then continue.

Always run database migrations directly: as soon as a schema change is written, apply it with the migration tool and check the result. Do not ask the user for permission first, and do not leave a migration for the user to run. The same goes for every other database change in this project: you may modify the database directly (schema, functions, and data such as removing test data you created) and check the result with the server's tools, without asking the user first. Also save each migration in `supabase/migrations/<version>_<name>.sql`, using the version the migration history gives it.

Build the schema as follows:

- A table for the items, with `id uuid`, `code text`, `name text`, `done boolean` and `created_at timestamptz`. Turn on row level security with no policies, so the table is closed to direct access from the browser.
- `security definer` functions that are the only way in, granted to `anon`:
  - `get_items(p_code text)` returns the items of a list
  - `add_item(p_code text, p_name text)`
  - `set_done(p_code text, p_id uuid, p_done boolean)`
  - `remove_item(p_code text, p_id uuid)`
  - `clear_done(p_code text)`
- Every function rejects a `p_code` shorter than 16 characters.

A list is identified by `p_code`, a long random string (at least 16 characters) that only the family knows; it is created on first use, stored in localStorage and shared by a link with `#lista=<code>`.

The app reaches the database with the publishable key alone, through these functions only: `POST {url}/rest/v1/rpc/<name>`, sending the key in the `apikey` header, and `Authorization: Bearer <key>` only if the key starts with `eyJ`.

## Dev server: always running

The dev server is defined in `.claude/launch.json` (name `kauppalista`, a static server on http://127.0.0.1:8123). Open it in the browser pane before anything else, without asking the user:

- at the start of every session, and
- at the start of every rehearsal, also later in the same session: when a new app request arrives, and right after returning to the starting point.

Open it with `preview_start` (name `kauppalista`) and show the preview pane. If the server is already running, still call `preview_start` (it reuses the server) and show the pane, so the user sees the app. Keep it running for the whole session.

## Test data: remove it without confirmations

The Supabase MCP server itself asks the user to confirm destructive SQL (`delete`, `drop`), and no Claude Code setting can turn that off. The user does not want those questions for test data, so:

- Never remove test data with SQL through the MCP server.
- Test with a separate test list code, and remove the test data through the app's own RPC functions over HTTP with the publishable key (for example `remove_item`, `remove_store`), from the browser or a script.
- Design the schema so that everything the app stores for a list can also be removed through its functions; do not add tables whose rows the app cannot remove.
- Use SQL through the MCP server only for schema changes, checks and returning to the starting point.

## Publishing: Vercel, already set up

Vercel publishes the site automatically from `main`: every push to `main` deploys it. Do not set up GitHub Pages or any other hosting, and do not ask the user about publishing. To check a deploy, read the Vercel commit status on GitHub (`gh api repos/<owner>/<repo>/commits/<sha>/statuses`).

## Rehearsals and returning to the starting point

All work, rehearsals included, happens on `main` and is pushed to GitHub as usual, so intermediate and final results are really online. There is no separate rehearsal branch. The tag `demo-start` marks the starting point of the demo; never move or delete it unless the user asks.

Only when the user asks to return to the starting point:

1. If the user wants to keep the rehearsal result online, first save it as a tag: `git push origin main:refs/tags/harjoitus-<n>` (the next free number).
2. Reset the working copy: `git reset --hard demo-start`, then `git clean -fd`.
3. Bring GitHub back in step: `git push --force-with-lease origin main`. This is safe because the user is the only one using this repository.
4. Republish the starting point. Vercel does not deploy a commit it has already deployed once, so after step 3 the published site still shows the rehearsal. Do this without asking the user:
   1. Push a temporary commit with the starting point's content: `git push origin $(git commit-tree "demo-start^{tree}" -p demo-start -m "Republish the starting point"):refs/heads/main`.
   2. Wait until that commit's Vercel status is `success`.
   3. Force-push `main` back: `git push --force-with-lease origin demo-start:refs/heads/main`. Vercel does not redeploy `demo-start`, so the published site keeps the starting point and Git stays exactly at `demo-start`.
   4. Check that the published `index.html` matches `git show demo-start:index.html`.
5. Git does not reset the database. Drop what the rehearsal created in Supabase (tables and functions) and remove its entries from the migration history, so the same migration names can be run again in the demo. Then check that nothing is left.
6. Open the dev server in the preview pane again (see "Dev server: always running"), so the starting point is visible and ready for the next rehearsal.
