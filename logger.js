const SENSITIVE_KEY = /(password|passphrase|pwd|hash|apikey|api_key|secret|token|cookie|authorization|credential|reset|sessionid|encryption)/i;
const SENSITIVE_TEXT = /(bearer\s+[A-Za-z0-9._-]+|apikey\s+[A-Za-z0-9._-]+|sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/gi;

export function sanitizeLogValue(value, depth = 0) {
  if (depth > 5) return '[truncated]';
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.replace(SENSITIVE_TEXT, '[REDACTED]');
  if (Array.isArray(value)) return value.slice(0, 20).map(item => sanitizeLogValue(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeLogValue(entry, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export function logEvent(level, event, meta = {}) {
  const record = {
    ts: new Date().toISOString(),
    level,
    event,
    ...sanitizeLogValue(meta)
  };
  const line = JSON.stringify(record);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event, meta) => logEvent('info', event, meta),
  warn: (event, meta) => logEvent('warn', event, meta),
  error: (event, meta) => logEvent('error', event, meta)
};
