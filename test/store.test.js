import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, addManualDays } from '../store.js';
import { transform } from '../transform.js';

test('perfil, medições e snapshots são armazenados e recuperados', () => {
  const store = openStore(':memory:');
  try {
    store.saveProfile('Atleta de teste');
    store.saveDay({ date: '2025-01-01', sleep: 420, hrv: 40 });
    const data = transform({ start: '2025-01-01', today: '2025-01-02', zone: 'UTC', at: '2025-01-02T12:00:00Z',
      sleep: [{ calendarDate: '2025-01-01', sleepTimeSeconds: 24000 }] });
    store.saveSnapshot(data);
    assert.equal(store.profile(), 'Atleta de teste');
    assert.deepEqual(store.latest(), data);
    const merged = addManualDays(store.latest(), store.listDays());
    assert.equal(merged.data.days[0].sleep, 400);
    assert.equal(merged.data.days[0].hrv, 40);
    assert.equal(merged.used, 1);
  } finally { store.close(); }
});
