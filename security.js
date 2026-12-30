import { safeEqual } from './crypto-utils.js';

export const SESSION_COOKIE_NAME = 'ldr_session';
export const CSRF_COOKIE_NAME = 'ldr_csrf';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RESET_TTL_MS = 60 * 60 * 1000;

export function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

export function isValidEmail(email) {
  const normalized = normalizeEmail(email);
  return normalized.length >= 5 && normalized.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized);
}

export function validatePasswordStrength(password) {
  if (typeof password !== 'string') return 'Senha inválida.';
  if (password.length < 8) return 'A senha deve ter no mínimo 8 caracteres.';
  if (password.length > 128) return 'A senha deve ter no máximo 128 caracteres.';
  if (!/[A-Za-z]/.test(password)) return 'A senha deve conter ao menos uma letra.';
  if (!/\d/.test(password)) return 'A senha deve conter ao menos um número.';
  return null;
}

export function sanitizeName(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 80);
}

export function isSecureRequest(req, env = process.env) {
  if (env.NODE_ENV === 'production') return true;
  if (env.FORCE_SECURE_COOKIES === 'true') return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return Boolean(req.socket?.encrypted);
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try { cookies[key] = decodeURIComponent(val); }
    catch { cookies[key] = val; }
  }
  return cookies;
}

export function serializeCookie(name, value, {
  maxAge,
  expires,
  httpOnly = true,
  sameSite = 'Lax',
  secure = false,
  path = '/'
} = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  if (Number.isFinite(maxAge)) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  if (expires instanceof Date) parts.push(`Expires=${expires.toUTCString()}`);
  return parts.join('; ');
}

export function appendSetCookie(res, cookie) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) res.setHeader('Set-Cookie', [cookie]);
  else if (Array.isArray(existing)) res.setHeader('Set-Cookie', [...existing, cookie]);
  else res.setHeader('Set-Cookie', [String(existing), cookie]);
}

export function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export function allowedOrigin(env = process.env) {
  if (!env.APP_URL) return null;
  try { return new URL(env.APP_URL).origin; }
  catch { return null; }
}

export function applySecurityHeaders(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (isSecureRequest(req, env)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  const origin = req.headers.origin;
  const configured = allowedOrigin(env);
  if (origin && configured && origin === configured) {
    res.setHeader('Access-Control-Allow-Origin', configured);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
    res.setHeader('Vary', 'Origin');
  }
}

export function verifyOrigin(req, env = process.env) {
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const host = req.headers.host;
  const forwardedHost = typeof req.headers['x-forwarded-host'] === 'string'
    ? req.headers['x-forwarded-host'].split(',')[0].trim()
    : '';
  const configured = allowedOrigin(env);
  const checkUrl = value => {
    try {
      const parsed = new URL(value);
      if (configured && parsed.origin === configured) return true;
      if (host && parsed.host === host) return true;
      if (forwardedHost && parsed.host === forwardedHost) return true;
      return false;
    } catch { return false; }
  };
  if (origin) return checkUrl(origin);
  if (referer) return checkUrl(referer);
  // Sem Origin/Referer (ex.: clientes API / curl / testes): permitido apenas se CSRF bater quando autenticado.
  return true;
}

export function verifyCsrf(req, session, formToken) {
  if (!session?.csrfToken) return false;
  const headerToken = req.headers['x-csrf-token'];
  const candidate = typeof headerToken === 'string' && headerToken.trim()
    ? headerToken.trim()
    : (typeof formToken === 'string' ? formToken.trim() : '');
  if (!candidate) return false;
  return safeEqual(session.csrfToken, candidate);
}

export class RateLimiter {
  constructor({
    windowMs = 60_000,
    maxAttempts = 5,
    baseBlockMs = 60_000,
    maxBlockMs = 30 * 60_000
  } = {}) {
    this.windowMs = windowMs;
    this.maxAttempts = maxAttempts;
    this.baseBlockMs = baseBlockMs;
    this.maxBlockMs = maxBlockMs;
    this.buckets = new Map();
  }

  _get(key, now) {
    let entry = this.buckets.get(key);
    if (!entry) {
      entry = { attempts: [], blockedUntil: 0, strikes: 0 };
      this.buckets.set(key, entry);
    }
    entry.attempts = entry.attempts.filter(ts => now - ts < this.windowMs);
    if (entry.blockedUntil && entry.blockedUntil <= now) {
      entry.blockedUntil = 0;
    }
    return entry;
  }

  check(key, now = Date.now()) {
    const entry = this._get(key, now);
    if (entry.blockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000))
      };
    }
    if (entry.attempts.length >= this.maxAttempts) {
      entry.strikes += 1;
      const blockMs = Math.min(this.maxBlockMs, this.baseBlockMs * (2 ** (entry.strikes - 1)));
      entry.blockedUntil = now + blockMs;
      entry.attempts = [];
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(blockMs / 1000))
      };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  recordFailure(key, now = Date.now()) {
    const entry = this._get(key, now);
    entry.attempts.push(now);
    if (entry.attempts.length >= this.maxAttempts) {
      entry.strikes += 1;
      const blockMs = Math.min(this.maxBlockMs, this.baseBlockMs * (2 ** (entry.strikes - 1)));
      entry.blockedUntil = now + blockMs;
      entry.attempts = [];
    }
    this._prune(now);
  }

  recordSuccess(key) {
    this.buckets.delete(key);
  }

  hit(key, now = Date.now()) {
    const result = this.check(key, now);
    if (!result.allowed) return result;
    this._get(key, now).attempts.push(now);
    this._prune(now);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  _prune(now) {
    if (this.buckets.size < 2000) return;
    for (const [k, v] of this.buckets.entries()) {
      if (v.blockedUntil <= now && v.attempts.every(ts => now - ts >= this.windowMs)) {
        this.buckets.delete(k);
      }
    }
  }
}
