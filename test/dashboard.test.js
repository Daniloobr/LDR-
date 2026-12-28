import test from 'node:test';
import assert from 'node:assert/strict';
import { transform, shiftDate } from '../transform.js';
import { validate } from '../schema.js';
import { render } from '../template.js';

// Dados exclusivamente sintéticos para testes automatizados.
function fixture() {
  return transform({
    start: '2025-01-01', today: '2025-01-03', zone: 'America/Sao_Paulo',
    at: '2025-01-03T15:00:00.000Z',
    sleep: [{ calendarDate: '2025-01-01', sleepTimeSeconds: 25200 }],
    hrv: [{ calendarDate: '2025-01-01', lastNightAvg: 45 }],
    summaries: [{ calendarDate: '2025-01-01', restingHeartRate: 0 }],
    battery: [{ bodyBatteryValuesArray: [[1735689600000, 50]] }],
    activities: [
      { activityId: 123, activityName: 'Nome privado', startTimeLocal: '2025-01-02 10:00:00',
        activityType: { typeKey: 'running' }, duration: 1800, distance: 5000 },
      { activityId: 123, startTimeLocal: '2025-01-02 10:00:00', activityType: { typeKey: 'running' } }
    ]
  });
}
test('conversões, lacunas, anonimização e deduplicação', () => {
  const data = fixture();
  validate(data);
  assert.equal(data.days[0].sleep, 420);
  assert.equal(data.days[0].rest, 0);
  assert.deepEqual(data.days[1], { date: '2025-01-02' });
  assert.equal(data.sessions.length, 1);
  assert.equal(data.sessions[0].r.distanceKm, 5);
  assert.equal(data.sessions[0].r.durationMinutes, 30);
  assert.ok(!JSON.stringify(data).includes('Nome privado'));
  assert.equal(shiftDate('2024-02-28', 1), '2024-02-29');
});
test('template preserva o JSON sem encerrar o elemento de dados', () => {
  const data = fixture();
  data.sessions[0].title = '</script><texto>';
  const html = render(data);
  const match = html.match(/<script id="data" type="text\/plain">([\s\S]*?)<\/script>/);
  assert.ok(match);
  assert.deepEqual(JSON.parse(match[1]), data);
  assert.ok(html.includes('<title>LDR · Dashboard</title>'));
  assert.ok(html.includes('content: "LDR"'));
});
test('schema rejeita campos extras e datas repetidas', () => {
  const data = fixture();
  data.days[1].privateId = 123;
  assert.throws(() => validate(data));
  delete data.days[1].privateId;
  data.days[1].date = data.days[0].date;
  assert.throws(() => validate(data));
});
