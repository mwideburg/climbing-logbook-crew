# Set up your own logbook

You need a computer with a web browser. Both services used here, GitHub and Supabase, have free plans. No coding or installing.

**Want an AI to guide you?** Give it this repo's address and say: *"Read AGENTS.md and help me set this up, one step at a time."*

Menus change over time. If a button isn't where this guide says, check the official GitHub or Supabase documentation.

## 1. Copy the app to your GitHub account

**Do**

1. Create an account at [github.com](https://github.com/signup), or sign in.
2. Open this repo's page and click **Fork** (top right), then **Create fork**.

**Check:** the page's title is now `your-username/climbing-logbook-crew`.

**If it fails:** GitHub needs your email verified before you can fork.

Your fork is **public**: anyone can read the files in it. Your logbook entries are not in it; they're in your private database.

## 2. Turn on your website

**Do:** in **your fork**, click **Settings**, then **Pages** (left sidebar). Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose the branch **main** and the folder **/ (root)**, and click **Save**.

**Check:** after a few minutes, reload that page. It shows your address, like `https://your-username.github.io/climbing-logbook-crew/`. Opening it says **Finish setup**. That's expected.

**If it fails:** the first publish can take 10 minutes. Make sure you're in your fork, not the original.

## 3. Create your database

**Do**

1. Create an account at [supabase.com](https://supabase.com/dashboard), or sign in.
2. Click **New project**. Name it `logbook`, choose the region closest to you, and set a database password.
3. Save that password in a password manager. You won't need it for this guide, and you should never share it.
4. If you're shown options for the Data API, leave it **enabled**.

**Check:** the project's page opens without a "setting up" message.

**If it fails:** a free account allows two active projects. Pause or delete one you don't use.

## 4. Create your login, and close sign-ups

This login is what you'll use in the app. It's separate from your Supabase account.

**Do**

1. In your project, click **Authentication**, then **Users**.
2. Click **Add user**, then **Create new user**. Enter your email and a new password, keep **Auto Confirm User** ticked, and click **Create user**.
3. Still under **Authentication**, open **Sign In / Providers**. Turn **off** **Allow new users to sign up**, and save.

**Check:** the Users list has exactly one user, and new sign-ups are off.

## 5. Create the tables

**Do**

1. In your fork on GitHub, open [setup.sql](setup.sql) and click the **Copy raw file** button.
2. In Supabase, click **SQL Editor**, paste, and click **Run**. If Supabase asks you to confirm the query, confirm it. The script doesn't delete anything.

3. Do the same with [add-voice-logging.sql](add-voice-logging.sql). The app needs it, even if you never use voice logging.

**Check:** the results say **Setup complete** and **Voice logging is ready**. In **Table Editor** you see six tables, and `locations` has Gym 1 and Gym 2.

**If it fails:** the message says why.

- *Expected exactly 1 login:* redo step 4, then run the script again.
- *Already set up:* the tables are there. Go on to the next step.

## 6. Connect the app to your database

**Do**

1. In Supabase, click **Connect** at the top of the project. Copy the **Project URL** (`https://....supabase.co`) and the **publishable key** (`sb_publishable_...`). Both are also under **Project Settings**, in **Data API** and **API Keys**.
2. In your fork on GitHub, open [config.js](config.js) and click the pencil icon (**Edit this file**).
3. Replace `YOUR_PROJECT_URL` and `YOUR_PUBLISHABLE_KEY` with your two values. Keep the quote marks.
4. Click **Commit changes**, and confirm.

**Check:** wait a few minutes, open your website and reload. You see **Sign in to your logbook**.

**If it fails**

- *Still says Finish setup:* a value is missing, or a quote mark or comma was removed. Browsers can keep the old file for up to 10 minutes.
- *Says config.js has a secret key:* do what the message says. You copied the wrong key.

The publishable key is meant to be public: on its own it can't read or change anything. **Never** put a secret key, a `service_role` key or a password in any file in your fork.

## 7. Sign in and try it

**Do:** open your website, sign in with the login from step 4, start a climbing session at Gym 1, add a climb and save. Then delete that test session.

**Check:** the session shows under Recent Sessions, and is gone after you delete it.

**If it fails:** *Invalid login credentials* means the email or password differs from step 4. You can reset it under **Authentication**, **Users**.

**On your phone:** open the same address and use your browser's **Add to Home Screen**.

## 8. Make the lists yours

Rename Gym 1 and Gym 2, and add the exercises you do. The easiest way is to tell your AI what you want and run the SQL it writes: [CUSTOMIZE.md](CUSTOMIZE.md) has a message to copy.

**Check:** after reloading the app, your names are in the lists.

## 9. Connect your AI (optional)

This lets an AI answer questions about your training from your data. Connecting an AI to a database carries risks: something it reads could try to steer it. Keep the connection **read-only** and limited to this one project, as below.

**Do**

1. Find your project ID: it's the part of your Project URL between `https://` and `.supabase.co`.
2. Your connection address is this, with your ID in place of `PROJECT_REF`:

   ```
   https://mcp.supabase.com/mcp?project_ref=PROJECT_REF&read_only=true
   ```

3. **Claude:** go to [claude.ai/customize/connectors](https://claude.ai/customize/connectors), add a custom connector with that address, and sign in to Supabase when asked. Add it this way, not with the ready-made Supabase connector, so both limits apply.
4. Create a project in Claude. Paste [ai/instructions.md](ai/instructions.md) into its instructions, and add your own filled-in copy of [ai/my-climbing.md](ai/my-climbing.md) as a project file. Keep that filled-in copy out of your fork.

**ChatGPT (untested):** it may support the same address; which plans do is described on [OpenAI's page](https://help.openai.com/en/articles/12584461).

**Check:** ask *"How many sessions have I logged?"* The answer matches the app. Example questions are in [ai/prompts.md](ai/prompts.md).

## If your logbook stops working

- **After a week or so without use,** free Supabase projects pause. Open your project in the Supabase dashboard and click **Restore** (or **Resume**). Your data is kept.
- **"Couldn't load the app":** check your connection and reload.

## Getting fixes

On your fork's main page, click **Sync fork**, then **Update branch**. Your `config.js` and your data stay as they are. If GitHub offers to **discard commits**, don't: that would undo your `config.js`.

## Back up your data

Backups are your job. In **SQL Editor**, this returns everything as one block of text; copy it into a file on your own computer:

```sql
select json_build_object(
  'locations', (select json_agg(t) from locations t),
  'exercises', (select json_agg(t) from exercises t),
  'sessions',  (select json_agg(t) from sessions t),
  'climbs',    (select json_agg(t) from climbs t),
  'training',  (select json_agg(t) from training t)
);
```

Never upload a backup to your fork: it's public.
