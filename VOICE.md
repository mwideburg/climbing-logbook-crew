# Log climbs by talking to your AI

Say "I just flashed a V2, kind of hard", and your AI puts it in your logbook. It asks when something's missing, such as whether you sent it, and reads back what it saved.

It needs your logbook to be set up already ([SETUP.md](SETUP.md)). It logs climbs only, not training yet.

**What the AI can and can't do.** Your database enforces this, not just the connector:

| Can | Can't |
|-----|-------|
| Read your logbook | Delete anything |
| Log a climb, and start that day's session if there isn't one | Change anything you logged in the app |
| Fix a climb it logged, for 24 hours | Change its own climbs after that |

Do the steps in order, and don't go on until a step's **Check** is right. Until step 7, nothing can log climbs for you.

## 1. Update the database

Do this **before** publishing the new app version. The new app doesn't load climbs without it.

1. Make a backup first (end of SETUP.md).
2. Copy [add-voice-logging.sql](add-voice-logging.sql) into Supabase's **SQL Editor** and click **Run**.

**Check:** the result says **Voice logging is ready**, and your current app still works.

## 2. Add your gym's color tags (optional)

For a gym that uses colors instead of grades. Each row is a gym, a color, its range, and the grade it counts as in your log:

```sql
insert into tag_colors (location, color, low, high, counts_as) values
  ('Gym 1', 'green',  'V0', 'V2', 'V1'),
  ('Gym 1', 'orange', 'V4', 'V6', 'V5')
on conflict (location, color) do update
  set low = excluded.low, high = excluded.high, counts_as = excluded.counts_as;
```

Use lower-case colors, and gym names exactly as in your `locations` table.

## 3. Publish the app

Merge the new version, wait a few minutes and reload the app.

**Check:** a climb now has **Board**, **Effort** and **Holds**, and your old climbs are all there.

## 4. Check the signing key

In Supabase, open **Project Settings**, **JWT Keys**. The key in use must be **ECC (P-256)** or **RSA**. If it's a legacy shared secret, follow the page's steps to migrate and rotate to a new key. You may have to sign in to the app again.

## 5. Turn on sign-in for the connector

1. **Authentication**, **URL Configuration:** set **Site URL** to your app's address without a slash at the end, such as `https://YOU.github.io/YOUR-REPO`.
2. **Authentication**, **OAuth Server:** turn it on, set the **Authorization Path** to `/index.html`, and allow **dynamic client registration**. Save.

Supabase calls this feature a beta. Dynamic registration lets any program *ask* for access. Nothing gets in unless you're signed in and tap **Allow**, so refuse a request you didn't start.

## 6. Deploy the connector

1. In **Edge Functions**, click **Deploy a new function**, then **Via Editor**.
2. Name it `logbook`. Replace the example code with all of [supabase/functions/logbook/index.ts](supabase/functions/logbook/index.ts), and deploy.
3. In the function's settings, turn **off** the **Verify JWT** option. The connector checks your sign-in itself.

**Check:** open `https://PROJECT_REF.supabase.co/functions/v1/logbook/oauth-protected-resource`. You see a line of text with `authorization_servers` in it. If it says *Missing authorization header*, the option in 3 is still on.

## 7. Connect Claude

1. At [claude.ai/customize/connectors](https://claude.ai/customize/connectors), add a custom connector with the address `https://PROJECT_REF.supabase.co/functions/v1/logbook`.
2. Your logbook opens. Sign in, check that it says **Answers to claude.ai**, and tap **Allow**.
3. Keep your read-only connection as it is. It's for questions about your training.

**Check:** ask Claude "Which gyms are in my logbook?"

**Asking before each climb:** in the connector's settings, choose whether Claude may use `log_climb` and `fix_climb` without asking you each time.

## 8. Try it

Say: *"I'm at Gym 1. I just flashed a V2, kind of hard."* Claude should log it and read it back. Then say *"actually, that was a V3"*. Check both in the app, and delete the test climb there.

## Turning it off

Remove the connector in Claude, then turn off **OAuth Server** in Supabase. Your climbs stay.
