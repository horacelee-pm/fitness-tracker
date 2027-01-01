(function () {
  const L = globalThis.TrackerLogic;
  const store = globalThis.TrackerStore;
  // decimals: how precisely an amount can be entered in this unit.
  const UNITS = {
    reps: { decimals: 0 },
    steps: { decimals: 0 },
    minutes: { decimals: 2 },
    hours: { decimals: 2 },
    miles: { decimals: 2 },
  };
  const MAX_GOAL = 100000000;
  const MAX_AMOUNT = 1000000;
  const LOG_PREVIEW = 10;
  // days: the length used for the even-pace line, averaged for months.
  const VIEWS = {
    day: { label: 'Daily', days: () => 1 },
    week: { label: 'Weekly', days: () => 7 },
    month: { label: 'Monthly', days: (year) => L.daysInYear(year) / 12 },
  };

  const $ = (id) => document.getElementById(id);
  const amount = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const oneDecimal = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
  // Paces round up, so following the number shown always reaches the goal.
  const paceText = (n, unit) => amount(L.roundUp(n, UNITS[unit].decimals || 1));
  const dayTarget = (n, unit) => L.roundUp(n, UNITS[unit].decimals);
  const parseFor = (text, max, unit) => L.parseAmount(text, max, UNITS[unit].decimals);
  const amountError = (max, unit) => (UNITS[unit].decimals
    ? `Enter a number above 0, up to ${amount(max)}, with no more than 2 decimals.`
    : `Enter a whole number from 1 to ${amount(max)}.`);
  const inputMode = (unit) => (UNITS[unit].decimals ? 'decimal' : 'numeric');
  const parseLocal = (date) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d); };
  const longDate = (date) => parseLocal(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const monthName = (m) => new Date(2000, m - 1, 1).toLocaleDateString('en-US', { month: 'short' });

  let today = L.toDateString(new Date());
  let selectedDate = today;
  let users = [];
  let user = null; // whose progress is being shown
  let managing = false; // showing the Users view
  let editingUserId = null;
  let exercises = []; // the current user's
  let current = null; // the exercise being shown
  let goal = null;
  let entries = [];
  let wanted = {}; // { userId, exerciseId } being switched to, until it has loaded
  let latestRefresh = 0;
  let lastLoaded = 0;
  let form = null; // null, or { exercise } with exercise null when adding a new one
  let editingId = null;
  let editingIn = null; // which list the edit was opened from: 'day-entries' or 'log'
  let showAll = false;
  let view = 'day';
  let bars = []; // what the chart is showing, in date order
  let activeBar = -1;
  let toastTimer;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(text, label, onClick) {
    const b = el('button', 'quiet', text);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }

  function errorText(error) {
    if (error.code === '23505') return 'That name is already in use. Choose a different one.';
    return "Couldn't reach your data, so the last change may not be saved. Check your internet connection, then reload the page.";
  }

  // Runs a storage action, then reloads and redraws. Returns false if it could not be completed.
  async function run(action) {
    try {
      await action?.();
      await refresh();
      return true;
    } catch (error) {
      console.error(error);
      wanted = {};
      $('loading').hidden = true;
      if (!await store.isUnlocked()) { showLock(); return false; }
      $('fatal').textContent = errorText(error);
      $('fatal').hidden = false;
      return false;
    }
  }

  // Loads everything first and only then changes what is shown, so the screen and the
  // exercise being added to always match. If a newer refresh has started, it takes over.
  async function refresh() {
    const ticket = ++latestRefresh;
    const year = L.yearOf(today);
    const userId = wanted.userId ?? user?.id ?? store.getLastUser();
    const nextUsers = await store.listUsers(year);
    const nextUser = nextUsers.find((u) => u.id === userId) ?? nextUsers[0];
    if (!nextUser) throw new Error('No users came back');
    const exerciseId = wanted.exerciseId
      ?? (nextUser.id === user?.id ? current?.id : null)
      ?? store.getLastExercise(nextUser.id);
    const next = nextUser.exercises.find((x) => x.id === exerciseId) ?? nextUser.exercises[0] ?? null;
    const nextEntries = next ? await store.listEntries(next.id, year) : [];
    if (ticket !== latestRefresh) return;

    if (nextUser.id !== user?.id) selectedDate = today;
    if (nextUser.id !== user?.id || next?.id !== current?.id) resetTracker();
    wanted = {};
    users = nextUsers;
    user = nextUser;
    exercises = user.exercises;
    current = next;
    goal = current?.goal ?? null;
    entries = nextEntries;
    lastLoaded = Date.now();
    $('fatal').hidden = true;
    $('loading').hidden = true;
    $('lock').hidden = true;
    $('app').hidden = false;

    if (!form && !goal) openForm(current); // first visit, or a new year
    render();
  }

  function showLock() {
    latestRefresh++; // drop anything still loading
    user = null;
    current = null;
    users = [];
    entries = [];
    managing = false;
    resetTracker();
    $('toast').replaceChildren();
    $('app').hidden = true;
    $('loading').hidden = true;
    $('fatal').hidden = true;
    $('lock').hidden = false;
    document.title = 'Fitness tracker';
    $('passcode-input').focus();
  }

  // Fills the form once on opening, so a redraw never overwrites what is being typed.
  function openForm(exercise) {
    form = { exercise };
    $('name-input').value = exercise?.name ?? '';
    $('unit-input').value = exercise?.unit ?? 'reps';
    $('goal-input').value = exercise && goal ? amount(goal.target) : '';
    $('name-error').textContent = '';
    $('goal-error').textContent = '';
  }

  function render() {
    renderUserBar();
    renderExercises();
    $('users-view').hidden = !managing;
    $('setup').hidden = managing || !form;
    $('tracker').hidden = managing || Boolean(form);
    document.title = managing || form ? 'Fitness tracker' : `${current.name}, ${user.name}`;
    if (managing) return renderUsers();
    if (form) return renderSetup();

    const s = L.computeStats(goal.target, entries, today);
    $('title').textContent = current.name;
    $('goal-text').textContent = `${s.year} goal: ${amount(goal.target)} ${current.unit}`;
    renderStats(s);
    renderForm(s);
    renderChart(s);
    renderMat(s);
    renderEntries();
  }

  function renderUserBar() {
    $('user-bar').hidden = false;
    $('manage-users').hidden = managing;
    $('user-switch').replaceChildren(...users.map((u) => {
      const b = el('button', '', u.name);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(u === user));
      b.addEventListener('click', () => showUser(u));
      return b;
    }));
  }

  // Clears everything that belongs to the user or exercise being left.
  function resetTracker() {
    form = null;
    editingId = null;
    showAll = false;
    $('reps-input').value = '';
    $('log-error').textContent = '';
  }

  async function showUser(next) {
    store.setLastUser(next.id);
    managing = false;
    wanted = { userId: next.id };
    await run();
    $('user-switch').querySelector('[aria-pressed="true"]')?.focus();
  }

  function renderUsers() {
    $('user-list').replaceChildren(...users.map((u) => (u.id === editingUserId ? editUserRow(u) : viewUserRow(u))));
  }

  function viewUserRow(u) {
    const count = u.exercises.length;
    const row = el('li');
    row.append(
      el('span', 'when', u.name),
      el('span', 'reps', `${count} ${count === 1 ? 'exercise' : 'exercises'}`),
      button('Edit', `Edit ${u.name}`, () => { editingUserId = u.id; renderUsers(); $('edit-user').select(); }),
    );
    // There is always at least one user.
    if (users.length > 1) row.append(button('Delete', `Delete ${u.name}`, () => deleteUser(u)));
    return row;
  }

  function editUserRow(u) {
    const row = el('li');
    const input = el('input');
    input.id = 'edit-user';
    input.maxLength = 40;
    input.value = u.name;
    input.setAttribute('aria-label', `Name for ${u.name}`);
    const close = () => { editingUserId = null; renderUsers(); };
    const save = async () => {
      const name = cleanName(input.value);
      const problem = userNameProblem(name, u.id);
      if (problem) {
        input.setAttribute('aria-invalid', 'true');
        toast(problem);
        input.focus();
        return;
      }
      editingUserId = null;
      await run(() => store.saveUser({ id: u.id, name }));
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') save();
      if (e.key === 'Escape') close();
    });
    row.append(input, button('Save', 'Save name', save), button('Cancel', 'Cancel change', close));
    return row;
  }

  async function deleteUser(u) {
    if (!window.confirm(`Delete ${u.name}, their exercises and everything logged for them? This can't be undone.`)) return;
    const deleted = await run(() => store.deleteUser(u.id));
    if (!deleted) return;
    store.setLastUser(user.id);
    toast(`Deleted ${u.name}`);
  }

  const cleanName = (text) => text.trim().replace(/\s+/g, ' ');

  function userNameProblem(name, ownId) {
    if (!name) return 'Enter a name.';
    const same = users.find((u) => u.id !== ownId && u.name.toLowerCase() === name.toLowerCase());
    return same ? `There is already a user named ${same.name}. Use a different name.` : '';
  }

  function renderExercises() {
    const adding = form && !form.exercise;
    $('exercises').hidden = managing || exercises.length === 0;
    const tabs = exercises.map((x) => {
      const b = el('button', '', x.name);
      b.type = 'button';
      if (x === current && !adding) b.setAttribute('aria-current', 'page');
      b.addEventListener('click', () => showExercise(x));
      return b;
    });
    const add = el('button', 'add', 'Add exercise');
    add.type = 'button';
    if (adding) add.setAttribute('aria-current', 'page');
    add.addEventListener('click', () => { openForm(null); render(); $('name-input').focus(); });
    $('exercises').replaceChildren(...tabs, add);
  }

  async function showExercise(exercise) {
    store.setLastExercise(user.id, exercise.id);
    if (exercise.id === current?.id) resetTracker(); // leaves the add form
    wanted = { userId: user.id, exerciseId: exercise.id };
    await run();
    $('exercises').querySelector('[aria-current]')?.focus();
  }

  function renderSetup() {
    const year = L.yearOf(today);
    const { exercise } = form;
    $('setup-title').textContent = !exercise ? (users.length > 1 ? `Add an exercise for ${user.name}` : 'Add an exercise')
      : goal ? `Edit ${exercise.name}` : `Set your ${year} goal`;
    $('goal-label').textContent = `Goal for ${year}`;
    $('goal-save').textContent = exercise ? 'Save' : 'Add exercise';
    // Nothing to go back to until the current exercise has a goal.
    $('goal-cancel').hidden = !goal;
    $('delete-exercise').hidden = !exercise;
    renderGoalHint();
  }

  function renderGoalHint() {
    const unit = $('unit-input').value;
    $('goal-input').inputMode = inputMode(unit);
    const target = parseFor($('goal-input').value, MAX_GOAL, unit);
    if (!target) { $('goal-hint').textContent = ''; return; }
    const s = L.computeStats(target, form.exercise ? entries : [], today);
    $('goal-hint').textContent = s.remaining
      ? `That's ${paceText(s.paceToday, unit)} ${unit} a day from today through December 31.`
      : "You've already reached that total.";
  }

  function renderStats(s) {
    $('ytd').textContent = amount(s.yearToDate);
    // Rounded down so 100% only shows once the goal is really met.
    const percent = `${oneDecimal(Math.floor(s.percent * 10) / 10)}% of goal`;
    const gap = Number(s.aheadBy.toFixed(UNITS[current.unit].decimals ? 1 : 0));
    $('ytd-note').textContent = s.remaining === 0 ? percent
      : gap === 0 ? `${percent}, on an even pace`
      : `${percent}, ${amount(Math.abs(gap))} ${gap > 0 ? 'ahead of' : 'behind'} an even pace`;

    $('remaining').textContent = amount(s.remaining);
    $('remaining-note').textContent = s.remaining === 0 ? 'Goal reached'
      : s.daysLeft === 1 ? 'Today is the last day'
      : `${s.daysLeft} days left, including today`;

    $('pace').textContent = s.remaining === 0 ? '0' : paceText(s.paceToday, current.unit);
    $('pace-note').textContent = s.remaining === 0 ? 'Anything more is a bonus'
      : s.todayReps > 0 && s.paceFromTomorrow !== null ? `Today's target. From tomorrow, ${paceText(s.paceFromTomorrow, current.unit)} a day`
      : 'Every day from today through December 31';
  }

  function renderForm(s) {
    const isToday = selectedDate === today;
    $('reps-label').textContent = `Add ${current.unit} for ${isToday ? 'today' : longDate(selectedDate)}`;
    $('reps-input').inputMode = inputMode(current.unit);
    $('date-input').min = `${s.year}-01-01`;
    $('date-input').max = today;
    $('date-input').value = selectedDate;

    if (!isToday) {
      const done = L.totalsByDate(entries)[selectedDate] || 0;
      $('today-line').textContent = `${amount(done)} logged that day`;
      return;
    }
    const target = dayTarget(s.paceToday, current.unit);
    $('today-line').textContent = s.remaining === 0 ? `${amount(s.todayReps)} done today`
      : s.todayReps >= target ? `${amount(s.todayReps)} done today, target of ${amount(target)} met`
      : `${amount(s.todayReps)} done today, ${amount(target - s.todayReps)} to go`;
  }

  const shortDate = (date) => parseLocal(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  function periodName({ start, end }) {
    if (view === 'day') return longDate(start);
    if (view === 'month') return parseLocal(start).toLocaleDateString('en-US', { month: 'long' });
    return start === end ? shortDate(start) : `${shortDate(start)} to ${shortDate(end)}`;
  }

  function renderChart(s) {
    const unit = current.unit;
    const pace = s.evenPace * VIEWS[view].days(s.year);
    bars = L.periods(view, L.totalsByDate(entries), today);
    activeBar = -1;
    const top = L.niceMax(Math.max(pace, ...bars.map((b) => b.total)));

    $('chart-heading').textContent = `${unit[0].toUpperCase()}${unit.slice(1)} over time`;
    $('chart-views').replaceChildren(...Object.entries(VIEWS).map(([key, { label }]) => {
      const b = el('button', '', label);
      b.type = 'button';
      b.dataset.view = key;
      b.setAttribute('aria-pressed', String(key === view));
      return b;
    }));
    $('chart-axis').replaceChildren(...[top, top / 2, 0].map((n) => el('span', '', n.toLocaleString('en-US', { maximumSignificantDigits: 3 }))));

    const slots = bars.map(({ total }) => {
      const slot = el('div', 'slot');
      if (total) {
        const bar = el('i');
        bar.style.height = `${(total / top) * 100}%`;
        slot.append(bar);
      }
      return slot;
    });
    const line = el('div', 'pace-line');
    line.style.bottom = `calc(${(pace / top) * 100}% - 1px)`;
    $('chart-plot').replaceChildren(...slots, line);
    const active = bars.filter((b) => b.total).length;
    $('chart-plot').setAttribute('aria-label', `${VIEWS[view].label} ${unit} for ${current.name}, ${active} of ${bars.length} periods logged. Use the left and right arrow keys to read each one.`);

    const dateLabel = (text, position, className) => {
      const label = el('span', className, text);
      // Near the right edge, anchor from the right so the text stays on screen.
      if (!className && position > 0.85) label.style.right = 0;
      else label.style.left = `${position * 100}%`;
      return label;
    };
    $('chart-dates').replaceChildren(...(view === 'day'
      ? bars.filter((_, i) => i % 7 === 0).map((bar, i) => dateLabel(shortDate(bar.start), (i * 7) / bars.length, ''))
      : Array.from({ length: 12 }, (_, i) => dateLabel(monthName(i + 1), (i + 0.5) / 12, 'centered'))));
    $('chart-key').textContent = `Even pace for your goal: ${paceText(pace, unit)} ${unit} a ${view}`;
  }

  // Highlights one bar and shows its amount. Pass -1 to clear.
  function showBar(index, speak) {
    if (index >= 0 && (!bars[index] || bars[index].start > today)) return;
    if (index === activeBar) return;
    const plot = $('chart-plot');
    plot.querySelector('.active')?.classList.remove('active');
    plot.querySelector('.chart-tip')?.remove();
    activeBar = index;
    if (index < 0) return;
    plot.children[index].classList.add('active');
    const text = `${amount(bars[index].total)} ${current.unit}`;
    const tip = el('div', 'chart-tip');
    tip.append(el('b', '', text), periodName(bars[index]));
    plot.append(tip);
    // Beside the bar, on whichever side has more room.
    if (index < bars.length / 2) tip.style.left = `calc(${((index + 1) / bars.length) * 100}% + 4px)`;
    else tip.style.right = `calc(${(1 - index / bars.length) * 100}% + 4px)`;
    if (speak) $('chart-spoken').textContent = `${periodName(bars[index])}: ${text}`;
  }

  function renderMat(s) {
    const totals = L.totalsByDate(entries);
    const full = dayTarget(s.evenPace, current.unit);
    $('mat-key').textContent = `Each row is a day. A full row is ${amount(full)} or more. Click a day to add to it or edit it.`;
    let activeDays = 0;
    const panels = [];
    for (let m = 1; m <= 12; m++) {
      const panel = el('div', 'panel');
      panel.append(el('b', '', monthName(m)));
      const days = el('div', 'days');
      let monthTotal = 0;
      for (let d = 1; d <= L.daysInMonth(s.year, m); d++) {
        const date = `${s.year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const reps = totals[date] || 0;
        const day = el('div', 'day');
        if (date > today) day.classList.add('future');
        else { day.dataset.date = date; day.title = `${longDate(date)}: ${amount(reps)}`; }
        if (date === selectedDate) day.classList.add('selected');
        if (reps) {
          const bar = el('i');
          bar.style.width = `${Math.min(100, (reps / full) * 100)}%`;
          day.append(bar);
          activeDays++;
          monthTotal += reps;
        }
        days.append(day);
      }
      panel.append(days, el('div', 'month-total', monthTotal ? amount(monthTotal) : ''));
      panels.push(panel);
    }
    $('mat').replaceChildren(...panels);
    $('mat').setAttribute('aria-label', `Calendar of ${s.year}: ${current.name} logged on ${activeDays} ${activeDays === 1 ? 'day' : 'days'}. Use the date field to add to or edit a past day.`);
  }

  function renderEntries() {
    renderDayEntries();
    renderLog();
  }

  function renderDayEntries() {
    const sets = entries.filter((e) => e.date === selectedDate).reverse(); // oldest first
    $('day-entries').hidden = sets.length === 0;
    $('day-entries').setAttribute('aria-label', `Entries for ${longDate(selectedDate)}`);
    $('day-entries').replaceChildren(...sets.map((e, i) => entryRow(e, 'day-entries', `Entry ${i + 1}`)));
  }

  function renderLog() {
    $('log-empty').hidden = entries.length > 0;
    const visible = showAll ? entries : entries.slice(0, LOG_PREVIEW);
    $('log').replaceChildren(...visible.map((e) => entryRow(e, 'log', longDate(e.date))));
    $('show-all').hidden = entries.length <= LOG_PREVIEW;
    $('show-all').textContent = showAll ? 'Show fewer' : `Show all ${entries.length} entries`;
  }

  function entryRow(entry, list, label) {
    const editing = entry.id === editingId && list === editingIn;
    return editing ? editRow(entry, label) : viewRow(entry, list, label);
  }

  function viewRow(entry, list, label) {
    const row = el('li');
    const what = `${amount(entry.reps)} on ${longDate(entry.date)}`;
    row.append(
      el('span', 'when', label),
      el('span', 'reps', amount(entry.reps)),
      button('Edit', `Edit ${what}`, () => { editingId = entry.id; editingIn = list; renderEntries(); $('edit-reps').select(); }),
      button('Delete', `Delete ${what}`, async () => {
        if (await run(() => store.deleteEntry(entry.id))) {
          toast(`Deleted ${what}`, () => run(() => store.restoreEntry(entry)));
        }
      }),
    );
    return row;
  }

  function editRow(entry, label) {
    const row = el('li');
    const input = el('input');
    input.id = 'edit-reps';
    input.inputMode = inputMode(current.unit);
    input.value = entry.reps;
    input.setAttribute('aria-label', `${current.name} on ${longDate(entry.date)}`);
    const close = () => { editingId = null; renderEntries(); };
    const save = async () => {
      const reps = parseFor(input.value, MAX_AMOUNT, current.unit);
      if (!reps) {
        input.setAttribute('aria-invalid', 'true');
        toast(amountError(MAX_AMOUNT, current.unit));
        input.focus();
        return;
      }
      editingId = null;
      await run(() => store.updateEntry(entry.id, reps));
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') save();
      if (e.key === 'Escape') close();
    });
    row.append(el('span', 'when', label), input, button('Save', 'Save change', save), button('Cancel', 'Cancel change', close));
    return row;
  }

  function toast(message, undo) {
    clearTimeout(toastTimer);
    const box = el('div');
    box.append(el('span', '', message));
    if (undo) box.append(button('Undo', 'Undo', () => { $('toast').replaceChildren(); undo(); }));
    $('toast').replaceChildren(box);
    toastTimer = setTimeout(() => $('toast').replaceChildren(), undo ? 8000 : 4000);
  }

  function selectDate(date) {
    selectedDate = date;
    $('log-error').textContent = '';
    render();
  }

  // Turns the button off while saving, so a second press cannot save twice.
  function onSubmit(id, handler) {
    const submit = $(id).querySelector('[type="submit"]');
    $(id).addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      try { await handler(); } finally { submit.disabled = false; }
    });
  }

  onSubmit('lock-form', async () => {
    const passcode = $('passcode-input').value;
    $('passcode-error').textContent = '';
    try {
      if (!passcode) $('passcode-error').textContent = 'Enter the passcode.';
      else if (!await store.unlock(passcode)) $('passcode-error').textContent = "That passcode isn't right. Try again.";
    } catch (error) {
      console.error(error);
      $('passcode-error').textContent = error.code === 'over_request_rate_limit'
        ? 'Too many tries. Wait a few minutes, then try again.'
        : "Couldn't check the passcode. Check your internet connection, then try again.";
    }
    if ($('passcode-error').textContent) { $('passcode-input').select(); return; }
    $('passcode-input').value = '';
    await run();
  });

  $('lock-browser').addEventListener('click', async () => { await store.lock(); showLock(); });

  $('unit-input').append(...Object.keys(UNITS).map((unit) => {
    const option = el('option', '', unit[0].toUpperCase() + unit.slice(1));
    option.value = unit;
    return option;
  }));

  $('manage-users').addEventListener('click', () => {
    managing = true;
    editingUserId = null;
    $('user-input').value = '';
    $('user-error').textContent = '';
    render();
    $('users-title').focus();
  });

  $('users-done').addEventListener('click', () => { managing = false; render(); $('manage-users').focus(); });

  $('user-input').addEventListener('input', () => { $('user-error').textContent = ''; });

  onSubmit('user-form', async () => {
    const name = cleanName($('user-input').value);
    $('user-error').textContent = userNameProblem(name);
    if ($('user-error').textContent) { $('user-input').focus(); return; }
    if (!await run(() => store.saveUser({ name }))) return;
    $('user-input').value = '';
    $('user-input').focus();
    toast(`Added ${name}`);
  });

  $('name-input').addEventListener('input', () => { $('name-error').textContent = ''; });
  $('goal-input').addEventListener('input', () => { $('goal-error').textContent = ''; renderGoalHint(); });
  $('unit-input').addEventListener('change', () => { $('goal-error').textContent = ''; renderGoalHint(); });

  function nameProblem(name) {
    if (!name) return 'Enter a name for the exercise.';
    const same = exercises.find((x) => x.id !== form.exercise?.id && x.name.toLowerCase() === name.toLowerCase());
    return same ? `You already have ${same.name}. Use a different name.` : '';
  }

  onSubmit('goal-form', async () => {
    const name = cleanName($('name-input').value);
    const unit = $('unit-input').value;
    const target = parseFor($('goal-input').value, MAX_GOAL, unit);
    $('name-error').textContent = nameProblem(name);
    $('goal-error').textContent = target ? '' : amountError(MAX_GOAL, unit);
    if ($('name-error').textContent) { $('name-input').focus(); return; }
    if (!target) { $('goal-input').focus(); return; }

    const isNew = !form.exercise;
    const userId = user.id;
    const saved = await run(async () => {
      const id = await store.saveExercise({ id: form.exercise?.id, userId, name, unit }, L.yearOf(today), target);
      store.setLastExercise(userId, id);
      if (isNew) wanted = { userId, exerciseId: id };
      else form = null;
    });
    if (saved) $('reps-input').focus();
  });

  $('edit-goal').addEventListener('click', () => { openForm(current); render(); $('name-input').focus(); });

  $('goal-cancel').addEventListener('click', () => { form = null; render(); $('edit-goal').focus(); });

  $('delete-exercise').addEventListener('click', async () => {
    const { exercise } = form;
    if (!window.confirm(`Delete ${exercise.name}, its goals and everything logged for it? This can't be undone.`)) return;
    const deleted = await run(() => store.deleteExercise(exercise.id));
    if (deleted) toast(`Deleted ${exercise.name}`);
  });

  onSubmit('log-form', async () => {
    checkForNewDay();
    const typed = $('reps-input').value;
    const reps = parseFor(typed, MAX_AMOUNT, current.unit);
    $('log-error').textContent = reps ? '' : amountError(MAX_AMOUNT, current.unit);
    if (!reps) { $('reps-input').focus(); return; }
    const date = selectedDate;
    const exerciseId = current.id;
    let entry;
    const saved = await run(async () => {
      entry = await store.addEntry(exerciseId, date, reps);
      selectedDate = today;
    });
    if (!saved) return;
    if ($('reps-input').value === typed) $('reps-input').value = '';
    $('reps-input').focus();
    toast(`Added ${amount(reps)} for ${date === today ? 'today' : longDate(date)}`, () => run(() => store.deleteEntry(entry.id)));
  });

  $('date-input').addEventListener('change', () => {
    const value = $('date-input').value;
    if (value && value <= today && value >= `${L.yearOf(today)}-01-01`) { selectDate(value); return; }
    selectDate(today);
    $('log-error').textContent = `Pick a date from January 1 through today. The date is back to today.`;
  });

  $('chart-views').addEventListener('click', (e) => {
    const next = e.target.closest('[data-view]')?.dataset.view;
    if (!next) return;
    view = next;
    renderChart(L.computeStats(goal.target, entries, today));
    $('chart-views').querySelector('[aria-pressed="true"]').focus();
  });

  const barAt = (e) => {
    const box = $('chart-plot').getBoundingClientRect();
    return Math.min(bars.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * bars.length)));
  };
  $('chart-plot').addEventListener('pointermove', (e) => showBar(barAt(e)));
  $('chart-plot').addEventListener('pointerdown', (e) => showBar(barAt(e)));
  $('chart-plot').addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') showBar(-1); });
  $('chart-plot').addEventListener('blur', () => showBar(-1));
  $('chart-plot').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { showBar(-1); return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const latest = bars.findLastIndex((b) => b.start <= today);
    const next = activeBar < 0 ? latest : activeBar + (e.key === 'ArrowRight' ? 1 : -1);
    if (next >= 0) showBar(next, true);
  });

  $('mat').addEventListener('click', (e) => {
    const date = e.target.closest('[data-date]')?.dataset.date;
    if (!date) return;
    selectDate(date);
    $('reps-input').focus();
  });

  $('show-all').addEventListener('click', () => { showAll = !showAll; renderLog(); });

  // A tab left open overnight should move to the new day (and, on January 1, the new year).
  function checkForNewDay() {
    const now = L.toDateString(new Date());
    if (now === today) return false;
    if (selectedDate === today || L.yearOf(selectedDate) !== L.yearOf(now)) selectedDate = now;
    today = now;
    return true;
  }

  // Picks up changes made on other devices when coming back to this page. Leaves an
  // open edit alone, because redrawing would lose what has been typed.
  function refreshOnReturn() {
    if (document.hidden || !user) return;
    const editing = editingId !== null || editingUserId !== null;
    if (checkForNewDay() || (!editing && Date.now() - lastLoaded > 5000)) run();
  }
  document.addEventListener('visibilitychange', refreshOnReturn);
  window.addEventListener('focus', refreshOnReturn);
  setInterval(() => { if (user && checkForNewDay()) run(); }, 60000);

  store.onLocked(showLock);
  store.isUnlocked().then((unlocked) => (unlocked ? run() : showLock()));
})();
