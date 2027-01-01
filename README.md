# Fitness tracker

Set a yearly goal for any exercise, log what you do, and see the pace you need.

## Use it

Open the site and enter the passcode, once in each browser.

Use **Add exercise** to track something new, and **Edit name or goal** to rename it, change
its goal or delete it. Reps and steps take whole numbers; minutes, hours and
miles take up to 2 decimals.

Each user has their own exercises, goals and log. Switch with the names at the top, and use
**Manage users** to add, rename or delete people. Users are profiles, not logins: anyone with
the passcode can see and change all of them. **Lock this browser**, on the same page, makes it
ask for the passcode again.

To fix a past day, click it in the year chart or pick its date. Its entries appear under
the Add box, each with Edit and Delete.

## How the numbers work

- **Year to date**: everything logged since January 1.
- **Remaining**: goal minus year to date.
- **Daily pace to hit goal**: what was left this morning, divided by the days left
  including today. It stays fixed all day. Once you log something, the line beside it
  shows the pace from tomorrow.
- **Ahead of / behind an even pace**: compared with spreading the goal evenly from
  January 1 through yesterday.

- **Chart**: the last 30 days, or the whole year by week (Sunday to Saturday) or month.
  The dashed line is an even pace, the goal spread evenly over the full year.

## Files

- `js/logic.js`: calculations
- `js/store.js`: saving and loading, in Supabase
- `js/config.js`: which Supabase project to use
- `js/vendor/supabase.js`: Supabase's library, version 2.121.0
- `supabase/migrations/`: the database tables and access rules
- `js/app.js`: the page
- `tests/`: run with `node --test tests/*.test.js`

## Passcode

The app signs in to Supabase as one shared login, `shared@example.com`, whose password is the
passcode. That login must also be listed in the `private.members` table; other logins see nothing.
