import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGoal, progressFor } from '../goals.js';
import { openStore } from '../store.js';
import { transform } from '../transform.js';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const goal = { title:'Treinos da semana', metric:'sessions', sport:'running', direction:'at_least',
  target:3, start:'2025-01-01', end:'2025-01-07' };
test('valida metas e calcula apenas dados observados', () => {
  const form = new URLSearchParams(Object.entries(goal).map(([k,v]) => [k,String(v)]));
  assert.deepEqual(parseGoal(form), goal);
  form.set('end','2024-12-31');
  assert.throws(() => parseGoal(form));
  const sessions = [
    {date:'2025-01-01',sport:'running',done:true},
    {date:'2025-01-02',sport:'cycling',done:true},
    {date:'2025-01-03',sport:'running',done:true}
  ];
  assert.deepEqual(progressFor(goal, [], sessions, '2025-01-02'), {value:1,percent:100/3,samples:1});
  assert.equal(progressFor(goal, [], [], '2025-01-02').value, null);
  const sleep = {...goal,metric:'sleep',sport:'all',target:420};
  assert.equal(progressFor(sleep,[{date:'2025-01-01',sleep:400},{date:'2025-01-02',sleep:440}],[],'2025-01-02').value,420);
  const upper = {...sleep,direction:'at_most'};
  assert.equal(progressFor(upper,[{date:'2025-01-01',sleep:500}],[],'2025-01-02').percent,84);
});

test('histórico consolidado não duplica sessões e metas podem ser arquivadas', () => {
  const store = openStore(':memory:');
  try {
    const data = transform({start:'2025-01-01',today:'2025-01-02',zone:'UTC',at:'2025-01-02T12:00:00Z',
      sleep:[{calendarDate:'2025-01-01',sleepTimeSeconds:25200}],
      activities:[{activityId:1,activityType:{typeKey:'running'},startTimeLocal:'2025-01-01T12:00:00',duration:1800}]});
    store.saveSnapshot(data);
    store.saveSnapshot({...data,at:'2025-01-02T13:00:00Z'});
    store.saveDay({date:'2025-01-01',sleep:400,hrv:45});
    const history = store.history('2025-01-01','2025-01-07');
    assert.equal(history.sessions.length,1);
    assert.equal(history.days[0].sleep,420);
    assert.equal(history.days[0].hrv,45);
    const id=store.saveGoal(goal);
    store.saveGoal({...goal,target:4},id);
    assert.equal(store.goals()[0].target,4);
    store.archiveGoal(id,true);
    assert.equal(store.goals()[0].archived,1);
    store.archiveGoal(id,false);
    assert.equal(store.goals()[0].archived,0);
  } finally { store.close(); }
});

test('migra snapshots antigos e mantém metas após reabrir o banco', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ldr-test-'));
  const path = join(directory, 'test.sqlite');
  try {
    const legacy = new DatabaseSync(path);
    legacy.exec('CREATE TABLE snapshots (at TEXT PRIMARY KEY, payload TEXT NOT NULL)');
    const data = transform({start:'2025-01-01',today:'2025-01-02',zone:'UTC',at:'2025-01-02T12:00:00Z',
      sleep:[{calendarDate:'2025-01-01',sleepTimeSeconds:25200}]});
    legacy.prepare('INSERT INTO snapshots VALUES (?,?)').run(data.at,JSON.stringify(data));
    legacy.close();
    let store = openStore(path);
    try {
      assert.equal(store.history('2025-01-01','2025-01-02').days[0].sleep,420);
      store.saveGoal(goal);
    } finally { store.close(); }
    store = openStore(path);
    try {
      assert.equal(store.goals().length,1);
      assert.equal(store.history('2025-01-01','2025-01-02').days[0].sleep,420);
    } finally { store.close(); }
  } finally { rmSync(directory,{recursive:true,force:true}); }
});
