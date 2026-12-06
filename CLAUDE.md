# Kauppalista

A shopping list app for the user and their family. It must work on a computer, iPhone and Android (a PWA: plain HTML, CSS and JavaScript, no build step). The UI is in Finnish.

## Database: already connected, do not ask about it

The Supabase project is already chosen and connected. Never ask the user which database to use, for its URL, or for keys. Use these:

- URL: `https://bwlymjzograuoxloeuts.supabase.co`
- Publishable key (safe in browser code): `sb_publishable_0pyTRMIE5SqEMDcnPxMOcw__kbwO3y5`
- Both are already in `config.js` as `window.KAUPPALISTA = { url, key }`. Read them from there.
- Never use or ask for a `service_role` key.

You do not have access to this project through the Supabase connector, so do not try to create projects, run migrations or inspect it with those tools. The database is reached from the app with the publishable key alone, through these functions (call them with `POST {url}/rest/v1/rpc/<name>`, sending the key in the `apikey` header, and `Authorization: Bearer <key>` only if the key starts with `eyJ`):

- `get_items(p_code text)` returns the items of a list
- `add_item(p_code text, p_name text)`
- `set_done(p_code text, p_id uuid, p_done boolean)`
- `remove_item(p_code text, p_id uuid)`
- `clear_done(p_code text)`

Items have `id`, `name`, `done` and `created_at`. A list is identified by `p_code`, a long random string (at least 16 characters) that only the family knows; it is created on first use, stored in localStorage and shared by a link with `#lista=<code>`. The table itself is closed to direct access, so use only these functions.
