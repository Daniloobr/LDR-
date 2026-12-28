import { localDate } from './transform.js';

// Métricas descritivas. Os alvos são definidos pelo usuário.
export const metrics = {
  sleep: { label: 'Sono médio', unit: 'min', kind: 'average' },
  hrv: { label: 'HRV média', unit: 'ms', kind: 'average' },
  rest: { label: 'FC de repouso média', unit: 'bpm', kind: 'average' },
  sessions: { label: 'Sessões concluídas', unit: 'sessões', kind: 'sum' },
  minutes: { label: 'Tempo de treino', unit: 'min', kind: 'sum' },
  distance: { label: 'Distância de treino', unit: 'km', kind: 'sum' }
};
export const sports = { all: 'Todas as modalidades', running: 'Corrida', cycling: 'Ciclismo', swimming: 'Natação', strength: 'Musculação' };
export const validDate = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export function parseGoal(form) {
  const title = (form.get('title') || '').trim();
  const metric = form.get('metric') || '';
  const sport = form.get('sport') || 'all';
  const direction = form.get('direction') || 'at_least';
  const start = form.get('start') || '', end = form.get('end') || '';
  const target = Number(form.get('target'));
  if (!title || title.length > 80) throw new Error('Informe um nome de até 80 caracteres.');
  if (!Object.hasOwn(metrics, metric) || !Object.hasOwn(sports, sport)) throw new Error('Métrica ou modalidade inválida.');
  if (!['at_least', 'at_most'].includes(direction)) throw new Error('Direção inválida.');
  if (metrics[metric].kind === 'sum' && direction !== 'at_least') throw new Error('Metas de treino usam um mínimo.');
  if (metrics[metric].kind === 'average' && sport !== 'all') throw new Error('Esta métrica não usa modalidade.');
  if (metric === 'distance' && sport === 'strength') throw new Error('Distância não se aplica à musculação.');
  if (!Number.isFinite(target) || target <= 0 || target > 100000) throw new Error('Informe um alvo positivo válido.');
  if (!validDate(start) || !validDate(end) || end < start) throw new Error('Informe um período válido.');
  return { title, metric, sport, direction, target, start, end };
}
export function progressFor(goal, days, sessions, today) {
  const end = goal.end < today ? goal.end : today;
  if (end < goal.start) return { value: null, percent: null, samples: 0 };
  const metric = metrics[goal.metric];
  let values;
  if (metric.kind === 'average') {
    values = days.filter(d => d.date >= goal.start && d.date <= end)
      .map(d => d[goal.metric]).filter(v => Number.isFinite(v));
  } else {
    const selected = sessions.filter(s => s.done && s.date >= goal.start && s.date <= end &&
      (goal.sport === 'all' || s.sport === goal.sport));
    values = selected.map(s => goal.metric === 'sessions' ? 1 :
      goal.metric === 'minutes' ? s.r?.durationMinutes : s.r?.distanceKm).filter(v => Number.isFinite(v));
  }
  if (!values.length) return { value: null, percent: null, samples: 0 };
  const sum = values.reduce((a, b) => a + b, 0);
  const value = metric.kind === 'average' ? sum / values.length : sum;
  const percent = goal.direction === 'at_most' ? (value <= goal.target ? 100 : 100 * goal.target / value) :
    Math.min(100, 100 * value / goal.target);
  return { value, percent, samples: values.length };
}
