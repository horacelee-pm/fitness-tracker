# Fitness tracker

Set a yearly goal for any exercise, log what you do, and see the pace you need.

## Use it

Open `index.html` in your browser. There is nothing to install.

Use **Add exercise** to track something new, and **Edit name or goal** to rename it, change
its goal or delete it. Reps and steps take whole numbers; minutes, hours and
miles take up to 2 decimals.

Each user has their own exercises, goals and log. Switch with the names at the top, and use
**Manage users** to add, rename or delete people. There are no passwords: anyone using this
browser can see and change every user.

Data is saved in that browser only. Clearing its site data, or switching to another
browser or computer, starts you from empty.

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
- `js/store.js`: saving and loading (the part Supabase would replace)
- `js/app.js`: the page
- `tests/`: run with `node --test tests/*.test.js`
