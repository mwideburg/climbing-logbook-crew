# Your locations and exercises

Your logbook starts with these:

| Locations | Exercises |
|-----------|-----------|
| Gym 1 | Deadlift |
| Gym 2 | Bench Press |
| | Squat |
| | Pull Up |

The app has no settings screen for these lists. You change them in Supabase, on the website, and no code changes are needed.

**To see a change in the app, reload the page.** The app loads each list once after it opens. Both lists are shown in A to Z order.

## The easiest way: ask your AI

Tell your AI (Claude, ChatGPT or another) what you want changed, and it writes the SQL for you. You don't need to know any SQL, and the AI doesn't need to be connected to your database.

1. Copy this message, fill in your changes and send it:

   ```text
   Write SQL for me to run in the Supabase SQL Editor to update my logbook's lists.
   The tables are "locations" and "exercises". Each has the columns "id" (filled in
   automatically), "name" (unique) and "active" (false hides it from the app).
   To rename, use UPDATE, so my history follows the new name. To remove something,
   set active to false instead of deleting it.

   My changes:
   - Rename Gym 1 to ...
   - Add these exercises: ...
   - Hide ...

   Then end with a query that shows both lists.
   ```

2. In your Supabase project, click **SQL Editor**, paste what the AI gave you and click **Run**.
3. Check that the lists in the result are what you wanted, then reload the app.

If you get an error, paste it back to your AI.

You run the SQL yourself: if you connected your AI to your database ([SETUP.md](SETUP.md), step 9), that connection is read-only and can't change anything.

You can also make changes by hand, as below.

## Using the Table Editor

Open your project at [supabase.com/dashboard](https://supabase.com/dashboard), then click **Table Editor** in the left sidebar. Click the `locations` table or the `exercises` table. Both work the same way.

Each row has three columns:

| Column | What it is |
|--------|------------|
| `id` | A number Supabase fills in. Leave it alone |
| `name` | What the app shows. No two rows can have the same name |
| `active` | `TRUE` shows it in the app. `FALSE` hides it |

### Add one

1. Click **Insert**, then **Insert row**.
2. Type the `name`. Leave `id` and `active` as they are.
3. Click **Save**.

### Rename one

For example, to change "Gym 1" to your gym's real name:

1. Double-click the name.
2. Type the new name and press Enter.

Your past sessions and sets change to the new name too, so your history stays together. Always rename this way. Adding a new row instead would split your history between the two names.

### Hide one you no longer use

Double-click its `active` value and choose `FALSE`. It disappears from the app's lists, and your past entries keep it. Set it back to `TRUE` to show it again.

### Delete one

Tick the box at the left of the row, then click **Delete**. This only works if you have never logged anything with it. If you have, Supabase refuses with a "foreign key" error: hide it instead.

## Using the SQL Editor (faster for several at once)

Click **SQL Editor** in the left sidebar, paste one of these, change the names and click **Run**.

Rename your two gyms:

```sql
update locations set name = 'Your first gym'  where name = 'Gym 1';
update locations set name = 'Your second gym' where name = 'Gym 2';
```

Add locations:

```sql
insert into locations (name) values
  ('Outdoor'),
  ('Home Wall');
```

Add exercises:

```sql
insert into exercises (name) values
  ('Overhead Press'),
  ('Hangboard'),
  ('Barbell Row');
```

Hide one, or show it again:

```sql
update exercises set active = false where name = 'Bench Press';
update exercises set active = true  where name = 'Bench Press';
```

See both lists as they are now:

```sql
select 'location' as list, name, active from locations
union all
select 'exercise', name, active from exercises
order by list, name;
```

Names must match exactly, including capital letters. To put an apostrophe in a name, type it twice: `'Sam''s Gym'`.

## Where to make your changes

Make them in Supabase, not in `setup.sql`. That script only runs once, on an empty database, and editing it in your copy of the repo can get in the way of **Sync fork** later.
