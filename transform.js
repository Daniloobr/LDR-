import { createHash } from 'node:crypto';
const sports = {
  running: 'running', trail_running: 'running', treadmill_running: 'running',
  track_running: 'running', indoor_running: 'running', virtual_run: 'running',
  street_running: 'running', ultra_run: 'running', ultra_running: 'running',
  cycling: 'cycling', road_biking: 'cycling', mountain_biking: 'cycling',
  indoor_cycling: 'cycling', virtual_ride: 'cycling', gravel_cycling: 'cycling',
  cyclocross: 'cycling', track_cycling: 'cycling', road_cycling: 'cycling', biking: 'cycling',
  lap_swimming: 'swimming', open_water_swimming: 'swimming', swimming: 'swimming',
  strength_training: 'strength', strength: 'strength'
};
const labels = { running: 'Corrida', cycling: 'Ciclismo', swimming: 'Natação', strength: 'Musculação' };
export const classifySport = typeKey => Object.hasOwn(sports, typeKey) ? sports[typeKey] : undefined;
// Identificador local determinístico, independente da ordem de sincronização.
export const localActivityId = id => parseInt(createHash('sha256').update('ldr-activity:' + String(id)).digest('hex').slice(0, 12), 16) || 1;
const number = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const put = (obj, key, value, factor = 1) => {
  if (number(value)) obj[key] = value * factor;
};
export function localDate(date, zone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const get = type => parts.find(p => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function shiftDate(date, days) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function datesBetween(start, end) {
  const result = [];
  for (let d = start; d <= end; d = shiftDate(d, 1)) result.push(d);
  return result;
}
export function transform({ sleep = [], hrv = [], summaries = [], battery = [], activities = [], start, today, zone, at }) {
  const days = datesBetween(start, today).map(date => ({ date }));
  const byDate = new Map(days.map(d => [d.date, d]));
  for (const item of sleep) {
    const value = item?.dailySleepDTO ?? item;
    const day = byDate.get(value?.calendarDate ?? item?.calendarDate);
    if (day) put(day, 'sleep', value?.sleepTimeSeconds ?? item?.sleepTimeSeconds, 1 / 60);
  }
  for (const item of hrv) {
    const day = byDate.get(item.calendarDate);
    if (day) put(day, 'hrv', item.lastNightAvg ?? item.lastNightAverage);
  }
  for (const item of summaries) {
    const day = byDate.get(item.calendarDate);
    if (day) {
      put(day, 'rest', item.restingHeartRate);
      put(day, 'ready', item.ready ?? item.trainingReadinessScore);
      put(day, 'strain', item.strain);
    }
  }
  const seen = new Set();
  const sessions = [];
  for (const a of activities) {
    if (a.isParent || a.activityId == null || seen.has(a.activityId)) continue;
    seen.add(a.activityId);
    const sport = classifySport(a.activityType?.typeKey);
    const date = a.startTimeLocal?.slice(0, 10);
    if (!sport || !byDate.has(date)) continue;
    const metrics = { ...a, ...Object.fromEntries(Object.entries(a.summaryDTO ?? {}).filter(([, v]) => v != null)) };
    const r = { source: 'garmin' };
    put(r, 'durationMinutes', metrics.duration, 1 / 60);
    put(r, 'distanceKm', metrics.distance, 1 / 1000);
    put(r, 'averagePowerWatts', metrics.averagePower ?? metrics.avgPower);
    put(r, 'averageSpeedKmh', metrics.averageSpeed, 3.6);
    put(r, 'calories', metrics.calories);
    if (sport === 'swimming' && number(metrics.averageSpeed) && metrics.averageSpeed > 0)
      r.averagePaceSecondsPer100 = 100 / metrics.averageSpeed;
    sessions.push({ id: localActivityId(a.activityId), date, sport, title: labels[sport], done: true, r });
  }
  const samples = [];
  for (const report of battery) {
    for (const pair of report.bodyBatteryValuesArray ?? []) {
      if (!Array.isArray(pair) || !number(pair[0]) || !number(pair[1]) || pair[1] > 100) continue;
      const d = new Date(pair[0]);
      if (!Number.isFinite(d.getTime())) continue;
      samples.push({ measurement: pair[1], observedAt: d.toISOString() });
    }
  }
  samples.sort((a, b) => a.observedAt.localeCompare(b.observedAt));
  const unique = [...new Map(samples.map(s => [s.observedAt, s])).values()];
  return { at, zone, today, days, sessions, source: [{ provider: 'garmin', status: 'connected', lastSyncAt: at }],
    battery: unique, muscles: {}, extraMcp: { records: {}, sensors: {} } };
}
