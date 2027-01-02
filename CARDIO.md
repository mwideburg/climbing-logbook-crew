# Cardio from Apple Health

Your hikes, runs and mountain bike rides, with heart rate and GPS, in your own database. Your watch records them, and when you tap **Sync Cardio**, an iPhone app called **Health Auto Export** sends the new ones here.

You need an iPhone, something that measures heart rate (such as an Apple Watch), and about 20 minutes. Health Auto Export is free for 7 days. After that, this setup needs its Premium plan.

Do the steps in order. Each ends with a **Check**.

## 1. Add the cardio tables

1. In Supabase, open **SQL Editor** and start a new query.
2. Paste in all of [add-cardio.sql](add-cardio.sql) and run it. It only adds tables. Your climbs and training aren't touched.

**Check:** it says *Cardio is ready*.

## 2. Deploy the receiving function

1. In Supabase, open **Edge Functions**, choose **Deploy a new function**, then **Via Editor**.
2. Name it exactly `cardio`.
3. Replace the example code with all of [supabase/functions/cardio/index.ts](supabase/functions/cardio/index.ts), and deploy.
4. In the function's settings, turn **Verify JWT** off. A phone has no sign-in to send. The function asks for your phone key instead, and the database checks it before anything is read or saved.

**Check:** open `https://YOUR-PROJECT.supabase.co/functions/v1/cardio` in a browser. It shows `{"cardio":"ready"}`.

## 3. Make your phone key

1. On your iPhone, open your logbook and go to **Cardio**, then **Cardio Setup**.
2. Set your days a week and birth year, and tap **Save**.
3. Tap **Make Phone Key**. Leave this screen open: the key is shown only once.

Keep the key private. All it can do is add cardio workouts and refresh ones sent before. If it gets out, tap **Replace Phone Key** and the old one stops working.

**Check:** you see an **Address** and an **Authorization header**, each with a Copy button.

## 4. Set up Health Auto Export

1. Install **Health Auto Export - JSON+CSV** and let it read your workouts, workout routes and heart rate.
2. Add an automation of the type **REST API**, with these settings:

   | Setting | Value |
   |---|---|
   | URL | The **Address** from step 3 |
   | HTTP header: key | `Authorization` |
   | HTTP header: value | The **Authorization header** from step 3, starting with `Bearer` |
   | Data type | Workouts |
   | Export format | JSON |
   | Export version | Version 2 |
   | Include Route Data | On |
   | Include Workout Metrics | On, grouped by **Seconds** |
   | Date range | Since Last Sync |
   | Batch Requests | On |

3. Keep the automation **enabled**. Automatic runs are optional: with them, and **Background App Refresh** in your iPhone's settings, workouts can also arrive by themselves.

**Check:** nothing yet. That's step 5.

## 5. Send one workout

1. In the automation, use **Manual Upload** with the dates of a single workout.
2. Open **Cardio** in your logbook, and open that workout.

**Check:** the distance and time match your watch, and there's a heart rate chart and a route.

## 6. Make the Sync Cardio shortcut

1. In Apple's **Shortcuts** app, make a new shortcut and name it exactly `Sync Cardio`.
2. Add the action **Run Custom Automation** from Auto Export, and choose the automation from step 4.
3. Run it once in the Shortcuts app, and allow what it asks for.
4. In your logbook, open **Cardio** and tap **Sync Cardio**. Your iPhone may ask whether to open Shortcuts: allow it.

**Check:** the shortcut runs without an error, and you're back on the Cardio page. From the Home Screen app, switch back yourself.

## 7. Bring in older workouts

Use **Manual Upload** again with older dates, **two weeks at a time**: routes are big, and a request that's too big is refused. Sending the same days twice is safe.

## Good to know

- **Timing:** a workout has to reach Apple Health on your iPhone first, which can take a few minutes after you stop your watch. If one is missing, tap **Sync Cardio** again.
- **What's kept:** hikes, runs, bike rides, walks and workouts your watch calls Other. Anything else is skipped.
- **Walks and Other** don't count toward your goal or totals. If one was really a hike, run or ride, open it and change its **Activity**. It then counts, and stays changed.
- **Bike rides:** outdoor ones are called Mountain Bike and indoor ones Bike Ride. Change a single one on its page, and it stays changed.
- **Recorded in two apps:** overlapping workouts count once. The one with heart rate wins.
- **Zones:** the max is estimated as 208 minus 0.7 times your age, which can be off by 10 or more. If you know yours, enter it in Cardio Setup.
- **Your routes:** they show where you live. They stay in your private database and are drawn without a map service.

## If it doesn't work

| What you see | What to do |
|---|---|
| Tapping Sync Cardio does nothing, or the shortcut isn't found | The shortcut's name must be exactly `Sync Cardio` |
| 401, *phone key is missing* or *wrong* | Check the header, or make a new key |
| 401, *Missing authorization header* | Turn **Verify JWT** off (step 2) |
| 400, *No workouts in there* | Set the data type to Workouts |
| 413, *Too much at once* | Send fewer days |
| 500, *couldn't be reached* | Run add-cardio.sql (step 1) |
| Saved, but no route or heart rate | Turn on both Include settings, and check what the app may read in Apple Health |

## Turning it off

Delete the shortcut and the automation on your phone and the `cardio` function in Supabase. Your workouts stay in your logbook.
