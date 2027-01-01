// The only file that knows where data lives. Every method is async so a Supabase
// version can replace this one without changing app.js.
//
// user:     { id, name, createdAt }
// exercise: { id, userId, name, unit, createdAt }
// goal:  { exerciseId, year, target }
// entry: { id, exerciseId, date, reps, createdAt }
(function () {
  const KEY = 'fitness-tracker';
  const LAST_USER_KEY = 'fitness-tracker-last-user';
  const LAST_EXERCISE_KEY = 'fitness-tracker-last-exercise';
  const VERSION = 3;

  // Owns everything logged before there were users, and starts off a new browser.
  const firstUser = () => ({ id: 'me', name: 'Me', createdAt: new Date(0).toISOString() });

  function upgrade(data) {
    // Version 1 tracked push-ups only and had no exercise list.
    if (data?.version === 1) {
      data = {
        ...data,
        version: 2,
        exercises: [{ id: 'pushups', name: 'Push-ups', unit: 'reps', createdAt: new Date(0).toISOString() }],
      };
    }
    // Version 2 had no users.
    if (data?.version === 2 && Array.isArray(data.exercises)) {
      const user = firstUser();
      data = {
        ...data,
        version: 3,
        users: [user],
        exercises: data.exercises.map((x) => ({ ...x, userId: user.id })),
      };
    }
    return data;
  }

  function read() {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return { version: VERSION, users: [firstUser()], exercises: [], goals: [], entries: [] };
    const data = upgrade(JSON.parse(raw));
    const lists = [data?.users, data?.exercises, data?.goals, data?.entries];
    if (data?.version !== VERSION || !lists.every(Array.isArray) || data.users.length === 0) {
      throw new Error('Saved data is not in the expected format');
    }
    return data;
  }

  // Removes exercises along with their goals and entries, from every year.
  function dropExercises(data, shouldDrop) {
    const ids = new Set(data.exercises.filter(shouldDrop).map((x) => x.id));
    data.exercises = data.exercises.filter((x) => !ids.has(x.id));
    data.goals = data.goals.filter((g) => !ids.has(g.exerciseId));
    data.entries = data.entries.filter((e) => !ids.has(e.exerciseId));
  }

  function remember(key, value) {
    try { localStorage.setItem(key, value); } catch { /* not important */ }
  }
  function recall(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  // Re-reads before each change so two open tabs do not overwrite each other.
  function change(fn) {
    const data = read();
    const result = fn(data);
    localStorage.setItem(KEY, JSON.stringify(data));
    return result;
  }

  const newId = () =>
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  globalThis.TrackerStore = {
    async getGoal(exerciseId, year) {
      return read().goals.find((g) => g.exerciseId === exerciseId && g.year === year) ?? null;
    },

    async listUsers() {
      return read().users;
    },

    // Leave out id to create a user.
    async saveUser({ id, name }) {
      return change((data) => {
        let user = data.users.find((u) => u.id === id);
        if (id && !user) throw new Error('User no longer exists');
        if (!user) {
          user = { id: newId(), createdAt: new Date().toISOString() };
          data.users.push(user);
        }
        user.name = name;
        return user;
      });
    },

    // Also removes everything the user tracked. The last user cannot be deleted.
    async deleteUser(id) {
      change((data) => {
        const users = data.users.filter((u) => u.id !== id);
        if (users.length === 0) throw new Error('There must be at least one user');
        data.users = users;
        dropExercises(data, (x) => x.userId === id);
      });
    },

    async listExercises(userId) {
      return read().exercises.filter((x) => x.userId === userId);
    },

    // Saves an exercise and its goal for the year together. Leave out id to create one for userId.
    // Renaming keeps the id, so goals and entries stay attached.
    async saveExercise({ id, userId, name, unit }, year, target) {
      return change((data) => {
        let exercise = data.exercises.find((x) => x.id === id);
        if (id && !exercise) throw new Error('Exercise no longer exists');
        if (!exercise) {
          if (!data.users.some((u) => u.id === userId)) throw new Error('User no longer exists');
          exercise = { id: newId(), userId, createdAt: new Date().toISOString() };
          data.exercises.push(exercise);
        }
        Object.assign(exercise, { name, unit });
        data.goals = data.goals.filter((g) => !(g.exerciseId === exercise.id && g.year === year));
        data.goals.push({ exerciseId: exercise.id, year, target });
        return exercise;
      });
    },

    async deleteExercise(id) {
      change((data) => dropExercises(data, (x) => x.id === id));
    },

    // Where to open next time. A convenience for this browser, so failures are ignored.
    getLastUser: () => recall(LAST_USER_KEY),
    setLastUser: (id) => remember(LAST_USER_KEY, id),
    getLastExercise: (userId) => recall(`${LAST_EXERCISE_KEY}:${userId}`),
    setLastExercise: (userId, id) => remember(`${LAST_EXERCISE_KEY}:${userId}`, id),

    async listEntries(exerciseId, year) {
      return read().entries
        .filter((e) => e.exerciseId === exerciseId && e.date.startsWith(`${year}-`))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    },

    async addEntry(exerciseId, date, reps) {
      const entry = { id: newId(), exerciseId, date, reps, createdAt: new Date().toISOString() };
      change((data) => data.entries.push(entry));
      return entry;
    },

    async updateEntry(id, reps) {
      change((data) => {
        const entry = data.entries.find((e) => e.id === id);
        if (!entry) throw new Error('Entry no longer exists');
        entry.reps = reps;
      });
    },

    async deleteEntry(id) {
      change((data) => { data.entries = data.entries.filter((e) => e.id !== id); });
    },

    async restoreEntry(entry) {
      change((data) => {
        if (!data.entries.some((e) => e.id === entry.id)) data.entries.push(entry);
      });
    },

    // Calls back when another tab changes the data.
    onChange(callback) {
      window.addEventListener('storage', (e) => {
        if (e.key === KEY || e.key === null) callback();
      });
    },
  };
})();
