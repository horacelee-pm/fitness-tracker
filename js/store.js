// The only file that knows where data lives: Supabase. See supabase/migrations for the tables.
//
// user:     { id, name, exercises }          stored in "people"
// exercise: { id, name, unit, goal }         goal is null or { target }, for the year asked for
// entry:    { id, exerciseId, date, reps, createdAt }
(function () {
  const config = globalThis.TRACKER_CONFIG;
  const db = globalThis.supabase.createClient(config.url, config.key, {
    auth: { storageKey: 'fitness-tracker-session', detectSessionInUrl: false },
  });
  const LAST_USER_KEY = 'fitness-tracker-last-user';
  const LAST_EXERCISE_KEY = 'fitness-tracker-last-exercise';
  const PAGE = 1000; // Supabase returns at most this many rows at a time

  async function ask(query) {
    const { data, error } = await query;
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return data;
  }

  function remember(key, value) {
    try { localStorage.setItem(key, value); } catch { /* not important */ }
  }
  function recall(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  const toEntry = (row) => ({
    id: row.id, exerciseId: row.exercise_id, date: row.date, reps: row.amount, createdAt: row.created_at,
  });

  globalThis.TrackerStore = {
    async isUnlocked() {
      const { data } = await db.auth.getSession();
      return Boolean(data.session);
    },

    // Returns false if the passcode is wrong. Throws if it could not be checked.
    async unlock(passcode) {
      const { error } = await db.auth.signInWithPassword({ email: config.email, password: passcode });
      if (!error) return true;
      if (error.code === 'invalid_credentials') return false;
      throw Object.assign(new Error(error.message), { code: error.code });
    },

    // 'local' because everyone shares this login: other browsers must stay unlocked.
    async lock() {
      await db.auth.signOut({ scope: 'local' });
    },

    onLocked(callback) {
      db.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') setTimeout(callback); });
    },

    // Every user with their exercises, and each exercise's goal for the year.
    async listUsers(year) {
      const rows = await ask(db.from('people')
        .select('id, name, exercises(id, name, unit, created_at, goals(target))')
        .eq('exercises.goals.year', year)
        .order('created_at').order('id')
        .order('created_at', { referencedTable: 'exercises' }));
      return rows.map((p) => ({
        id: p.id,
        name: p.name,
        exercises: p.exercises.map((x) => ({ id: x.id, name: x.name, unit: x.unit, goal: x.goals[0] ?? null })),
      }));
    },

    // Leave out id to create a user.
    async saveUser({ id, name }) {
      const rows = await ask(id
        ? db.from('people').update({ name }).eq('id', id).select('id')
        : db.from('people').insert({ name }).select('id'));
      if (!rows.length) throw new Error('User no longer exists');
    },

    // Also removes everything the user tracked. The database refuses to delete the last user.
    async deleteUser(id) {
      await ask(db.from('people').delete().eq('id', id));
    },

    // Saves an exercise and its goal for the year together. Leave out id to create one for userId.
    // Returns the exercise's id.
    async saveExercise({ id, userId, name, unit }, year, target) {
      return ask(db.rpc('save_exercise', {
        p_id: id ?? null, p_person_id: userId, p_name: name, p_unit: unit, p_year: year, p_target: target,
      }));
    },

    // Also removes the exercise's goals and entries, from every year.
    async deleteExercise(id) {
      await ask(db.from('exercises').delete().eq('id', id));
    },

    // Newest first.
    async listEntries(exerciseId, year) {
      const rows = [];
      for (;;) {
        const page = await ask(db.from('entries')
          .select('id, exercise_id, date, amount, created_at')
          .eq('exercise_id', exerciseId)
          .gte('date', `${year}-01-01`).lte('date', `${year}-12-31`)
          .order('date', { ascending: false }).order('created_at', { ascending: false }).order('id')
          .range(rows.length, rows.length + PAGE - 1));
        rows.push(...page);
        if (page.length < PAGE) return rows.map(toEntry);
      }
    },

    async addEntry(exerciseId, date, reps) {
      const [row] = await ask(db.from('entries').insert({ exercise_id: exerciseId, date, amount: reps }).select());
      return toEntry(row);
    },

    async updateEntry(id, reps) {
      const rows = await ask(db.from('entries').update({ amount: reps }).eq('id', id).select('id'));
      if (!rows.length) throw new Error('Entry no longer exists');
    },

    async deleteEntry(id) {
      await ask(db.from('entries').delete().eq('id', id));
    },

    async restoreEntry(entry) {
      await ask(db.from('entries').upsert({
        id: entry.id, exercise_id: entry.exerciseId, date: entry.date, amount: entry.reps, created_at: entry.createdAt,
      }, { onConflict: 'id', ignoreDuplicates: true }));
    },

    // Where to open next time. Kept in this browser only, so failures are ignored.
    getLastUser: () => recall(LAST_USER_KEY),
    setLastUser: (id) => remember(LAST_USER_KEY, id),
    getLastExercise: (userId) => recall(`${LAST_EXERCISE_KEY}:${userId}`),
    setLastExercise: (userId, id) => remember(`${LAST_EXERCISE_KEY}:${userId}`, id),
  };
})();
