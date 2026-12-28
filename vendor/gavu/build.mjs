// Montagem local. Não usa rede, pacotes externos, variáveis de acesso ou comandos de shell.
import fs from 'node:fs';
import process from 'node:process';
import console from 'node:console';
import { Buffer } from 'node:buffer';
import { join, relative, isAbsolute, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const fingerprint =
  '2aec2fefe6f3bffb815dfc8d47e69d2f74d72d2a7206ab7d003241eff7f30b90';
// SHA-256 do HTML vazio oficial, sem compressão, das versões 1.0.0 e 1.0.1.
const legacyTemplateHashes = new Set([
  '4aef2a3340c572206761b28bf6b7e4560d4c2d7ebec2a51e563204d86937f13f',
  '6309914d8c967277ff68f1272674d0939ab5109e1cef572d54a3918edb89ff3f',
]);
const limit = 16 * 1024 * 1024;
class ValidationError extends Error {}
function check(
  condition,
  message = 'Confira os campos de dados.json em SCHEMA.md.',
) {
  if (!condition) throw new ValidationError(message);
}

function read(file, max) {
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  );
  try {
    const stat = fs.fstatSync(fd);
    check(
      stat.isFile() && stat.size > 0 && stat.size <= max && stat.nlink === 1,
    );
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

const object = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const number = (value) => Number.isFinite(value) && value >= 0;
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const bool = (value) => typeof value === 'boolean';
const text = (value) =>
  typeof value === 'string' &&
  value.length <= 512 &&
  !/\p{Cc}|@|:\/\/|www\.|bearer\s|(?:token|password|secret|api[_-]?key)\s*[:=]|\b(?:sk-|gh[pousr]_|eyJ)[\w-]{12,}|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/iu.test(
    value,
  );
const date = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);
const instant = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
  Number.isFinite(Date.parse(value));
const one =
  (...values) =>
  (value) =>
    values.includes(value);
const optional = (rule) => (value) => value == null || rule(value);
const list = (rule) => (value) => Array.isArray(value) && value.every(rule);
const pair = (a, b) => (value) =>
  Array.isArray(value) && value.length === 2 && a(value[0]) && b(value[1]);
const shape = (fields) => (value) =>
  object(value) &&
  Object.keys(value).every((key) => Object.hasOwn(fields, key)) &&
  Object.entries(fields).every(([key, rule]) => rule(value[key]));
const map = (keyRule, rule) => (value) =>
  object(value) &&
  Object.entries(value).every(([k, v]) => keyRule(k) && rule(v));
const color = (value) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const measurements = Object.fromEntries(
  'durationMinutes distanceKm distanceMeters averagePaceSecondsPer100 averageStrokeRate swolf poolLengthMeters averageSpeedKmh averagePowerWatts normalizedPowerWatts calories expectedRpe effortScale'
    .split(' ')
    .map((k) => [k, optional(number)]),
);
const provider = one('gavu', 'garmin', 'apple_health', 'manual');
const exerciseName = (value) =>
  text(value) &&
  value.trim().length > 0 &&
  !Object.hasOwn(Object.prototype, value);
const session = shape({
  id: positive,
  date,
  sport: one('running', 'cycling', 'strength', 'swimming'),
  title: text,
  done: bool,
  flag: optional(bool),
  desc: optional(text),
  plan: optional(shape(measurements)),
  r: optional(shape({ ...measurements, source: optional(provider) })),
  work: optional(
    list(
      shape({
        name: exerciseName,
        kg: optional(number),
        sets: list(pair(optional(positive), optional(number))),
      }),
    ),
  ),
  moves: optional(list(pair(exerciseName, positive))),
});
const localId = (value) =>
  typeof value === 'string' && /^00000000-0000-4000-8000-\d{12}$/.test(value);
const nullable = (rule) => (value) => value === null || rule(value);
const entry = shape({
  date,
  eventId: localId,
  attemptId: localId,
  sessionId: localId,
  completedAt: instant,
  volumeKg: nullable(number),
  workoutRpe: nullable(one(1, 2, 3, 4, 5)),
  perSide: bool,
  recordingSource: optional(one('athlete', 'demonstration')),
  loadContext: optional(
    shape({
      convention: one(
        'barbell_total',
        'per_implement',
        'external_additional',
        'assistance',
        'machine_nominal',
        'added_plates',
        'none',
        'unknown',
      ),
      implementCount: one(null, 1, 2),
      equipmentContextId: one(null),
    }),
  ),
  sets: (value) =>
    list(
      shape({
        setNumber: positive,
        phase: one('warmup', 'working'),
        kind: one('standard', 'warmup', 'drop', 'failure'),
        side: one('both', 'left', 'right'),
        reps: nullable(positive),
        durationSeconds: nullable(number),
        loadKg: nullable(number),
      }),
    )(value) && value.length <= 40,
});
const group = one(
  'quads',
  'hamstrings',
  'calves',
  'glutes',
  'core',
  'chest',
  'back',
  'shoulders',
  'arms',
);
const schema = shape({
  at: instant,
  zone: (v) =>
    text(v) &&
    Boolean(
      new Intl.DateTimeFormat('pt-BR', { timeZone: v }).resolvedOptions()
        .timeZone,
    ),
  today: date,
  sessions: list(session),
  days: list(
    shape({
      date,
      sleep: optional(number),
      hrv: optional(number),
      rest: optional(number),
      ready: optional(number),
      strain: optional(number),
    }),
  ),
  muscles: map(
    group,
    shape({
      state: one('rested', 'recovering', 'fatigued'),
      contributors: list(text),
      recoversAt: nullable(instant),
    }),
  ),
  source: list(
    shape({
      provider: one('garmin', 'apple_health'),
      status: one('connected', 'disconnected'),
      lastSyncAt: optional(instant),
    }),
  ),
  battery: list(shape({ measurement: number, observedAt: instant })),
  preferences: optional(
    shape({
      sleep: optional(bool),
      palette: (v) => v === undefined || pair(color, color)(v),
    }),
  ),
  extraMcp: shape({
    goal: optional(text),
    threshold: optional(number),
    records: map(
      exerciseName,
      shape({
        id: (v) => typeof v === 'string' && /^gavu-exercise-\d+$/.test(v),
        group: text,
        entries: list(entry),
      }),
    ),
    sensors: map(
      (k) => /^[1-9]\d*$/.test(k),
      shape({ samples: list(pair(number, number)) }),
    ),
  }),
});
function validate(data) {
  check(schema(data));
  const { sessions, days, today, extraMcp } = data;
  check(
    days.at(-1)?.date === today &&
      days.every((day, i) => !i || day.date > days[i - 1].date),
  );
  const ids = new Set(sessions.map((s) => String(s.id)));
  check(
    ids.size === sessions.length &&
      Object.keys(extraMcp.sensors).every((k) => ids.has(k)),
  );
  check(
    sessions.every(
      (s) =>
        (!s.flag ||
          (number(s.r?.durationMinutes) && number(s.r?.distanceKm))) &&
        (!s.work ||
          s.work.every((w) => Object.hasOwn(extraMcp.records, w.name))),
    ),
  );
}
const marker = '<script id="data" type="text/plain">';
const encode = (data) => JSON.stringify(data).replaceAll('<', '\\u003c');
function main() {
  const mode = process.argv[2];
  check(
    mode === 'criar' || mode === 'atualizar',
    'Escolha criar ou atualizar.',
  );
  const folder = relative(import.meta.dirname, process.cwd());
  check(
    isAbsolute(folder) || folder === '..' || folder.startsWith('..' + sep),
    'Use uma pasta privada fora do modelo.',
  );
  const packed = read(
    join(import.meta.dirname, 'templates/horizonte.html.gz'),
    5 * 1024 * 1024,
  );
  check(
    createHash('sha256').update(packed).digest('hex') === fingerprint,
    'O modelo foi alterado. Interrompa a montagem.',
  );
  const html = gunzipSync(packed, { maxOutputLength: limit }).toString('utf8');
  const start = html.indexOf(marker) + marker.length;
  check(
    start >= marker.length && html.slice(start, start + 11) === '{}</script>',
  );
  const before = html.slice(0, start),
    after = html.slice(start + 2);
  const data = JSON.parse(read('dados.json', limit).toString('utf8'));
  validate(data);
  if (mode === 'atualizar') {
    const old = read('Painel.html', limit * 3).toString('utf8');
    const bodyStart = old.indexOf(marker) + marker.length;
    const bodyEnd = old.indexOf('</script>', bodyStart);
    check(bodyStart >= marker.length && bodyEnd > bodyStart);
    // Verifique todo o HTML fora do JSON. Nunca reutilize código da cópia anterior.
    const shell = old.slice(0, bodyStart) + '{}' + old.slice(bodyEnd);
    check(
      shell === html ||
        legacyTemplateHashes.has(
          createHash('sha256').update(shell).digest('hex'),
        ),
      'Essa cópia difere do modelo. Preserve o original e revise as alterações.',
    );
    const body = old.slice(bodyStart, bodyEnd);
    const previous = JSON.parse(body);
    validate(previous);
    check(encode(previous) === body);
    if (previous.preferences)
      data.preferences = { ...previous.preferences, ...data.preferences };
  }
  const body = encode(data);
  check(Buffer.byteLength(body) <= limit);
  fs.writeFileSync(
    mode === 'criar' ? 'Painel.html' : 'Atualizado.html',
    before + body + after,
    { flag: 'wx', mode: 0o600 },
  );
}

try {
  main();
} catch (error) {
  // Nunca copie trechos do JSON, caminhos ou valores privados para os logs.
  const safe = error instanceof ValidationError;
  console.error(
    safe
      ? error.message
      : 'Não foi possível montar a cópia. Verifique o formato, os arquivos e se o destino já existe.',
  );
  process.exitCode = 1;
}
