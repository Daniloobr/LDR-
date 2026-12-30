import test from 'node:test';
import assert from 'node:assert/strict';
import { localDate } from '../transform.js';
import { validate } from '../schema.js';

test('consulta e converte sete dias com respostas simuladas', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.GARMIN_PERSONAL_API_KEY;
  const previousAlias = process.env.GARMIN_API_KEY;
  const previousZone = process.env.GARMIN_ZONE;
  process.env.GARMIN_PERSONAL_API_KEY = 'test-fixture';
  process.env.GARMIN_API_KEY = '';
  process.env.GARMIN_ZONE = 'UTC';
  const today = localDate(new Date(), 'UTC');
  const requests = [];
  globalThis.fetch = async input => {
    const url = new URL(input);
    requests.push(url.pathname);
    const path = url.pathname;
    const json = value => Response.json(value);
    if (path.includes('personal-api-key/token')) return new Response('fixture-token');
    if (path.includes('userprofile/settings')) return json({});
    if (path.includes('dailySleepSummaries')) return json([{ calendarDate: today, sleepTimeSeconds: 24000 }]);
    if (path.includes('/hrv/daily/')) return json({ hrvSummaries: [{ calendarDate: today, lastNightAvg: 42 }] });
    if (path.includes('/v2/dailysummaries')) return json({ data: [{ calendarDate: today, restingHeartRate: 55 }] });
    if (path.includes('/bodyBattery/')) return json([{ bodyBatteryValuesArray: [[Date.now(), 65]] }]);
    if (path.includes('/search/activities')) return json([{
      activityId: 123, startTimeLocal: today + ' 10:00:00',
      activityType: { typeKey: 'running' }, duration: 1800, distance: 5000
    }]);
    if (path.includes('/activity/123')) return json({ summaryDTO: { calories: 300 } });
    throw new Error('Rota inesperada no teste');
  };
  try {
    const { fetchData } = await import('../garmin.js');
    const result = await fetchData(7);
    validate(result);
    assert.equal(result.days.length, 7);
    assert.equal(result.days.at(-1).hrv, 42);
    assert.equal(result.sessions[0].r.calories, 300);
    assert.equal(result.battery.length, 1);
    assert.ok(requests.some(p => p.includes('/activity/123')));
    assert.ok(!JSON.stringify(result).includes('fixture-token'));
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GARMIN_PERSONAL_API_KEY;
    else process.env.GARMIN_PERSONAL_API_KEY = previousKey;
    if (previousAlias === undefined) delete process.env.GARMIN_API_KEY;
    else process.env.GARMIN_API_KEY = previousAlias;
    if (previousZone === undefined) delete process.env.GARMIN_ZONE;
    else process.env.GARMIN_ZONE = previousZone;
  }
});

test('aceita respostas únicas de sono, HRV, resumos e bateria', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.GARMIN_PERSONAL_API_KEY;
  const previousAlias = process.env.GARMIN_API_KEY;
  const previousZone = process.env.GARMIN_ZONE;
  process.env.GARMIN_PERSONAL_API_KEY = 'test-fixture';
  process.env.GARMIN_API_KEY = '';
  process.env.GARMIN_ZONE = 'UTC';
  const today = localDate(new Date(), 'UTC');
  globalThis.fetch = async input => {
    const url = new URL(input);
    const path = url.pathname;
    const json = value => Response.json(value);
    if (path.includes('personal-api-key/token')) return new Response('fixture-token');
    if (path.includes('userprofile/settings')) return json({});
    if (path.includes('dailySleepSummaries')) return json({ calendarDate: today, sleepTimeSeconds: 24000 });
    if (path.includes('/hrv/daily/')) return json({ hrvSummaries: { calendarDate: today, lastNightAvg: 50 } });
    if (path.includes('/v2/dailysummaries')) return json({ data: { calendarDate: today, restingHeartRate: 52 } });
    if (path.includes('/bodyBattery/')) return json({ bodyBatteryValuesArray: [[Date.now(), 70]] });
    if (path.includes('/search/activities')) return json([]);
    throw new Error('Rota inesperada no teste');
  };
  try {
    const { fetchData } = await import('../garmin.js');
    const result = await fetchData(1);
    validate(result);
    assert.equal(result.days.at(-1).sleep, 400);
    assert.equal(result.days.at(-1).hrv, 50);
    assert.equal(result.days.at(-1).rest, 52);
    assert.equal(result.battery.length, 1);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GARMIN_PERSONAL_API_KEY;
    else process.env.GARMIN_PERSONAL_API_KEY = previousKey;
    if (previousAlias === undefined) delete process.env.GARMIN_API_KEY;
    else process.env.GARMIN_API_KEY = previousAlias;
    if (previousZone === undefined) delete process.env.GARMIN_ZONE;
    else process.env.GARMIN_ZONE = previousZone;
  }
});
