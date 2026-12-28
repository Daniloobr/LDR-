import { datesBetween, localDate, shiftDate } from '../transform.js';
import { validate } from '../schema.js';
const original = globalThis.fetch;
let tokenStatus, tokenReceived = false;
globalThis.fetch = async (...args) => {
  const response = await original(...args);
  if (new URL(args[0]).pathname.endsWith('/personal-api-key/token')) {
    tokenStatus = response.status;
    if (response.ok) tokenReceived = Boolean((await response.clone().text()).trim());
  }
  return response;
};
const { readGarmin, fetchData } = await import('../garmin.js');
try {
  const zone = process.env.GARMIN_ZONE || 'UTC';
  const today = localDate(new Date(), zone);
  const dates = datesBetween(shiftDate(today, -29), today);
  const data = await fetchData(30);
  validate(data);
  let nights = 0, stages = 0, hrv = 0, rests = 0;
  for (const date of dates) {
    const sleepResponse = await readGarmin('/sleep-service/sleep/dailySleep', { date });
    const sleep = sleepResponse?.dailySleepDTO ?? sleepResponse;
    if (Number(sleep?.sleepTimeSeconds) > 0) {
      nights++;
      if (['deepSleepSeconds', 'lightSleepSeconds', 'remSleepSeconds'].every(k => Number.isFinite(sleep[k]))) stages++;
    }
    const h = await readGarmin('/hrv-service/hrv/' + date);
    if (Number.isFinite(h?.hrvSummary?.lastNightAvg)) hrv++;
    const summary = await readGarmin('/usersummary-service/usersummary/daily', { calendarDate: date });
    if (Number.isFinite(summary?.restingHeartRate)) rests++;
  }
  const measured = data.days.filter(d => Number.isFinite(d.sleep));
  const mean = key => {
    const values = data.days.map(d => d[key]).filter(Number.isFinite);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  };
  console.log(JSON.stringify({
    T1: { status: tokenStatus, tokenReceived },
    T2: { nights, withStages: stages },
    T3: { nightlyValues: hrv },
    T4: { sessions: data.sessions.length, withDuration: data.sessions.filter(s => Number(s.r?.durationMinutes) > 0).length },
    T5: 'schema válido',
    period: { start: dates[0], end: today, meanSleepMinutes: mean('sleep'), meanHrv: mean('hrv'),
      meanRest: mean('rest'), individualRestDays: rests, sleepDaysInExport: measured.length }
  }, null, 2));
} catch {
  console.error('Consulta incompleta. Confira a conexão Garmin.');
  process.exitCode = 1;
} finally { globalThis.fetch = original; }
