// Run with: node --test tests/store.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const saved = new Map();
globalThis.localStorage = {
  getItem: (k) => (saved.has(k) ? saved.get(k) : null),
  setItem: (k, v) => saved.set(k, String(v)),
};
require('../js/store.js');
const store = globalThis.TrackerStore;

test('data from the push-ups-only version carries over', async () => {
  saved.clear();
  saved.set('fitness-tracker', JSON.stringify({
    version: 1,
    goals: [{ exerciseId: 'pushups', year: 2027, target: 15000 }],
    entries: [{ id: 'a', exerciseId: 'pushups', date: '2027-01-01', reps: 50, createdAt: '2027-01-01T18:00:00Z' }],
  }));
  const [me] = await store.listUsers();
  assert.equal(me.name, 'Me');
  const [pushups] = await store.listExercises(me.id);
  assert.equal(pushups.name, 'Push-ups');
  await store.saveExercise({ id: pushups.id, name: 'Wide push-ups', unit: 'reps' }, 2027, 16000);
  assert.equal((await store.listExercises(me.id))[0].name, 'Wide push-ups');
  assert.equal((await store.getGoal('pushups', 2027)).target, 16000);
  assert.equal((await store.listEntries('pushups', 2027))[0].reps, 50);
});

test('deleting one exercise leaves the others alone', async () => {
  saved.clear();
  const a = await store.saveExercise({ userId: 'me', name: 'Squats', unit: 'reps' }, 2027, 100);
  const b = await store.saveExercise({ userId: 'me', name: 'Running', unit: 'miles' }, 2027, 500);
  await store.addEntry(a.id, '2027-01-01', 10);
  await store.addEntry(b.id, '2027-01-01', 3.1);
  await store.deleteExercise(a.id);
  assert.deepEqual((await store.listExercises('me')).map((x) => x.name), ['Running']);
  assert.equal((await store.listEntries(a.id, 2027)).length, 0);
  assert.equal((await store.listEntries(b.id, 2027)).length, 1);
});

test('data from the version before users goes to the first user', async () => {
  saved.clear();
  saved.set('fitness-tracker', JSON.stringify({
    version: 2,
    exercises: [{ id: 'x', name: 'Squats', unit: 'reps', createdAt: '' }, { id: 'y', name: 'Running', unit: 'miles', createdAt: '' }],
    goals: [{ exerciseId: 'x', year: 2027, target: 100 }],
    entries: [{ id: 'a', exerciseId: 'x', date: '2027-01-01', reps: 50, createdAt: '' }],
  }));
  const [me] = await store.listUsers();
  await store.saveUser({ id: me.id, name: 'Alex' });
  assert.deepEqual((await store.listUsers()).map((u) => u.name), ['Alex']);
  assert.equal((await store.listExercises(me.id)).length, 2);
  assert.equal((await store.getGoal('x', 2027)).target, 100);
  assert.equal((await store.listEntries('x', 2027)).length, 1);
});

test('users are kept apart, and deleting one leaves the other alone', async () => {
  saved.clear();
  const a = await store.saveUser({ name: 'A' });
  const b = await store.saveUser({ name: 'B' });
  const squatsA = await store.saveExercise({ userId: a.id, name: 'Squats', unit: 'reps' }, 2027, 100);
  const squatsB = await store.saveExercise({ userId: b.id, name: 'Squats', unit: 'reps' }, 2027, 200);
  await store.addEntry(squatsA.id, '2027-01-01', 10);
  await store.addEntry(squatsB.id, '2027-01-01', 20);
  await store.deleteUser(a.id);
  assert.equal((await store.listEntries(squatsA.id, 2027)).length, 0);
  assert.equal(await store.getGoal(squatsA.id, 2027), null);
  assert.equal((await store.listEntries(squatsB.id, 2027))[0].reps, 20);
  await store.deleteUser(b.id);
  await assert.rejects(store.deleteUser('me'));
});
