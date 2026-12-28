import { readGarmin } from '../garmin.js';
import { datesBetween, localDate, shiftDate } from '../transform.js';
const today = localDate(new Date(), process.env.GARMIN_ZONE || 'America/Sao_Paulo');
const start = shiftDate(today, -29);
try {
  const range = await readGarmin('/sleep-service/sleep/dailySleepSummariesByDate', {
    startDate: start, endDate: today
  });
  const nights = new Map();
  function record(value, date) {
    const sleep = value?.dailySleepDTO ?? value;
    if (Number.isFinite(sleep?.sleepTimeSeconds) && sleep.sleepTimeSeconds > 0)
      nights.set(sleep.calendarDate || date, sleep.sleepTimeSeconds / 60);
  }
  for (const item of Array.isArray(range) ? range : []) record(item, item.calendarDate);
  if (!nights.size) {
    for (const date of datesBetween(start, today))
      record(await readGarmin('/sleep-service/sleep/dailySleep', { date }), date);
  }
  const values = [...nights.values()];
  console.log(JSON.stringify({ start, end: today, nights: values.length,
    averageMinutes: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null }));
} catch (error) {
  console.error(error.message.startsWith('Configure ') ? error.message : 'Consulta de sono incompleta.');
  process.exitCode = 1;
}
