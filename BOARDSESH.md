# Sync your board climbs from Boardsesh

[Boardsesh](https://www.boardsesh.com) is a free app for climbing boards. With this set up, **Sync Boards** on the home screen brings your Kilter, Tension, Decoy, So iLL and MoonBoard climbs into your logbook. It's optional: without step 2, the button doesn't show.

- You see what's new before it's saved, and choose the gym for each day.
- A climb you already logged by hand is recognized, not added again.
- It goes one way. Nothing is changed in Boardsesh.
- If you delete a climb in Boardsesh, it stays in your logbook.

## 1. Update the database

Copy [add-boardsesh.sql](add-boardsesh.sql) into Supabase's **SQL Editor** and click **Run**. It needs [add-voice-logging.sql](add-voice-logging.sql) to have been run before.

**Check:** the result says **Board sync is ready**.

## 2. Register your logbook with Boardsesh

1. Sign in at [boardsesh.com/developers/apps](https://www.boardsesh.com/developers/apps), confirm your email and accept the developer terms.
2. Create an app:

| Field | Value |
|-------|-------|
| Name | One of your own, such as *Captain's Climbing Log*. Names of boards aren't allowed |
| Publisher name | Your name |
| Homepage URL | Your app's address, such as `https://YOU.github.io/YOUR-REPO/` |
| Privacy policy URL | The same, with `privacy.html` at the end |
| Where the code is exchanged for tokens | **On the device or in the browser**. If you get a client secret, the other one was chosen: make a new app |
| Redirect URI | Your app's address again, **with** the slash at the end |

3. Put the **client ID** it gives you in `config.js`, as `boardseshClientId`. It isn't a secret.

## 3. Connect

Open your app, tap **Sync Boards**, then **Connect Boardsesh**, and allow it.

**Check:** your board climbs are listed. Nothing is saved until you tap **Save**.

Each phone or computer asks once. The permission ends after 90 days without a sync.
