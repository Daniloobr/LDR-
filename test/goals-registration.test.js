import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAdvancedGoal, calendarGoalRange } from '../goals-v2.js';
import { openStore } from '../store.js';

const base = { title:'Meta de teste', sport:'running', direction:'at_least',
  period:'monthly', start:'2025-01-01', end:'2025-01-31', target:'5' };

test('cadastro e edição de metas com dados fictícios', () => {
  const store = openStore(':memory:');
  try {
    for (const fields of [
      { metric:'distance' },
      { metric:'sessions', sport:'strength' },
      { metric:'minutes', sport:'cycling' },
      { metric:'sleep', sport:'all', target:'420' },
      { metric:'hrv', sport:'all', target:'45' },
      { metric:'rest', sport:'all', target:'60', direction:'at_most' },
      { metric:'pace', sport:'swimming', targetTime:'1:45' },
      { metric:'pr_time', sport:'running', prDistance:'5000', targetTime:'25:00' }
    ]) {
      const goal = parseAdvancedGoal(new URLSearchParams({ ...base, ...fields }));
      const id = store.saveGoal(goal);
      const saved = store.goals().find(item => item.id === id);
      assert.equal(saved.metric, goal.metric);
      assert.equal(saved.target, goal.target);
      assert.equal(saved.sport, goal.sport);
      store.saveGoal({ ...goal, title:'Meta editada' }, id);
      assert.equal(store.goals().find(item => item.id === id).title, 'Meta editada');
    }
  } finally { store.close(); }
});

test('distância não aceita musculação', () => {
  assert.throws(() => parseAdvancedGoal(new URLSearchParams({ ...base, metric:'distance', sport:'strength' })),
    /Distância não se aplica/);
});

test('períodos de calendário respeitam meses, trimestres e virada do ano', () => {
  assert.deepEqual(calendarGoalRange('2024-02-15','monthly'), {start:'2024-02-01',end:'2024-02-29'});
  assert.deepEqual(calendarGoalRange('2025-12-29','quarterly'), {start:'2025-10-01',end:'2025-12-31'});
  assert.deepEqual(calendarGoalRange('2025-12-29','yearly'), {start:'2025-01-01',end:'2025-12-31'});
  assert.deepEqual(calendarGoalRange('2025-01-01','weekly'), {start:'2024-12-30',end:'2025-01-05'});
  assert.equal(calendarGoalRange('2025-02-30','monthly'),null);
  assert.equal(calendarGoalRange('2025-01-01','custom'),null);
});
