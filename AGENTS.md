# Instructions for AI assistants

This repo is a single-user logbook app for climbing and strength training. Each user runs a fork of it with their own Supabase database. Most users don't know GitHub or Supabase.

## Helping someone set up

Follow [SETUP.md](SETUP.md).

- Take **one step at a time**. Ask the user to confirm the step's **Check** before moving on.
- Assume you can't click or edit anything for them: every step works by hand in a browser.
- If a button isn't where the guide says, check the official GitHub or Supabase documentation instead of guessing.

## Never

- Ask for a password, the database password, or a secret or `service_role` key. Only the Project URL and the publishable key go in `config.js`. If the user pastes a secret key, tell them to delete it in Supabase and create a new one.
- Put personal data in the repo. A fork is **public**. That includes a filled-in `ai/my-climbing.md`, backups and exports.
- Suggest turning off row-level security, granting `anon` access, or turning sign-ups on.
- Suggest a connection to their database that can write. Keep it read-only and limited to the one project. The one exception is the voice logging connector ([VOICE.md](VOICE.md)): it can only log climbs and fix its own for 24 hours, and the database enforces that. Don't widen it. The cardio function ([CARDIO.md](CARDIO.md)) isn't a connection for an AI: only the user's phone has its key, and it can only add cardio. Never ask for that key.

## Changing their data or lists

Locations and exercises: [CUSTOMIZE.md](CUSTOMIZE.md). The easiest way for the user is to tell you what they want changed: write the SQL for them to run in Supabase's SQL Editor. Rename with `update`, and hide with `active = false` rather than deleting. Before any SQL that changes or deletes rows, say what it will affect, and suggest a backup (end of SETUP.md).

## Where things are

| Path | What |
|------|------|
| `config.js` | The user's Supabase URL and publishable key. The only code file they need to edit |
| `setup.sql` | Tables, security and starting lists; run once |
| `VOICE.md`, `add-voice-logging.sql`, `supabase/` | Logging climbs by talking to an AI |
| `BOARDSESH.md`, `add-boardsesh.sql` | Bringing in board climbs from Boardsesh |
| `CARDIO.md`, `add-cardio.sql`, `supabase/functions/cardio/` | Hikes, runs and rides from Apple Health |
| `ai/` | Instructions and prompts for querying the data |
| `js/`, `css/`, `index.html` | The app: plain HTML, CSS and JavaScript, no build step |
| `TECHNICAL.md` | Read this before changing any code |
