import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import {
  GarminAuthError,
  getUserGarminClient,
  clearUserGarminClient,
  verifyGarminApiKey
} from './garmin.js';
import { render } from './template.js';
import { validate } from './schema.js';
import { datesBetween, localDate, shiftDate } from './transform.js';
import { addManualDays } from './store.js';
import { recordsPage } from './records-page.js';
import { goalsPage } from './goals-page.js';
import { parseAdvancedGoal, goalResults } from './goals-v2.js';
import { manualPr, bestMarks } from './prs.js';
import { prsPage } from './prs-page.js';
import { recalculate } from './pr-sync.js';
import { loginPage } from './login-page.js';
import { accountBar } from './garmin-ui.js';
import { openAuthDb, publicUser, publicGarminStatus, emptyUserPayload } from './auth-db.js';
import {
  encryptSecret,
  decryptSecret,
  hashPassword,
  verifyPassword,
  generateToken,
  hashToken,
  maskSecret
} from './crypto-utils.js';
import { logger } from './logger.js';
import {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  SESSION_TTL_MS,
  RESET_TTL_MS,
  normalizeEmail,
  isValidEmail,
  validatePasswordStrength,
  sanitizeName,
  isSecureRequest,
  parseCookies,
  serializeCookie,
  appendSetCookie,
  clientIp,
  applySecurityHeaders,
  verifyOrigin,
  verifyCsrf,
  RateLimiter
} from './security.js';

const compress = promisify(gzip);
const port = Number(process.env.PORT || 3000);
const period = Number(process.env.PERIOD_DAYS || 30);
const todayLocal = () => localDate(new Date(), process.env.GARMIN_ZONE || 'America/Sao_Paulo');

let authDbPromise;
function getAuthDb() {
  if (!authDbPromise) {
    authDbPromise = openAuthDb(process.env).catch(err => {
      authDbPromise = undefined;
      throw err;
    });
  }
  return authDbPromise;
}

// Caches e estados isolados estritamente por userId (nenhum singleton compartilhado entre contas).
const userDataCache = new Map();
const userPendingSync = new Map();
const userSyncState = new Map();
const userSyncCancelled = new Set();
const userWriteLocks = new Map();

async function withUserWriteLock(userId, fn) {
  const previous = userWriteLocks.get(userId) || Promise.resolve();
  let release;
  const current = new Promise(resolve => { release = resolve; });
  userWriteLocks.set(userId, current);
  await previous.catch(() => {});
  try { return await fn(); }
  finally {
    release();
    if (userWriteLocks.get(userId) === current) userWriteLocks.delete(userId);
  }
}

function findDuplicateActiveGoal(goals, candidate) {
  return goals.find(g => !g.archived &&
    g.title === candidate.title &&
    g.metric === candidate.metric &&
    g.sport === candidate.sport &&
    g.period === candidate.period &&
    g.start === candidate.start &&
    g.end === candidate.end &&
    g.target === candidate.target &&
    g.direction === candidate.direction &&
    (g.prDistance ?? null) === (candidate.prDistance ?? null));
}

// Limitadores de taxa para proteção contra força bruta e abuso.
const loginLimiterByKey = new RateLimiter({ windowMs: 60_000, maxAttempts: 5, baseBlockMs: 60_000, maxBlockMs: 30 * 60_000 });
const loginLimiterByIp = new RateLimiter({ windowMs: 60_000, maxAttempts: 20, baseBlockMs: 60_000, maxBlockMs: 30 * 60_000 });
const registerLimiter = new RateLimiter({ windowMs: 60_000, maxAttempts: 10, baseBlockMs: 60_000, maxBlockMs: 15 * 60_000 });
const forgotLimiter = new RateLimiter({ windowMs: 60_000, maxAttempts: 5, baseBlockMs: 60_000, maxBlockMs: 15 * 60_000 });

// Hash fictício gerado na inicialização para equalizar tempo de resposta no login quando o e-mail não existe.
const DUMMY_PASSWORD_HASH = await hashPassword('DummyPassword123!');

const heroSvg = readFileSync(new URL('./assets/endurance-hero.svg', import.meta.url));
const logoSvg = readFileSync(new URL('./assets/ldr-logo.svg', import.meta.url));
const accountBarJs = readFileSync(new URL('./assets/account-bar.js', import.meta.url));

function previewData() {
  const zone = process.env.GARMIN_ZONE || 'America/Sao_Paulo';
  const now = new Date();
  const today = localDate(now, zone);
  const preview = {
    at: now.toISOString(), zone, today,
    days: datesBetween(shiftDate(today, -29), today).map(date => ({ date })),
    sessions: [], source: [{ provider: 'garmin', status: 'disconnected' }],
    battery: [], muscles: {}, extraMcp: { records: {}, sensors: {} }
  };
  validate(preview);
  return preview;
}

function goalId(value) {
  if (!/^[1-9]\d*$/.test(value || '') || !Number.isSafeInteger(Number(value))) throw new Error('Meta inválida.');
  return Number(value);
}

async function readRawBody(req, maxBytes = 8192) {
  let body = '';
  for await (const chunk of req) {
    body += chunk.toString('utf8');
    if (Buffer.byteLength(body) > maxBytes) throw new Error('Formulário muito grande.');
  }
  return body;
}

async function readJsonBody(req, maxBytes = 8192) {
  const raw = await readRawBody(req, maxBytes);
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid');
    return parsed;
  } catch {
    throw new Error('JSON inválido.');
  }
}

async function formBody(req) {
  const raw = await readRawBody(req, 8192);
  if ((req.headers['content-type'] || '').includes('application/json')) {
    let value;
    try { value = JSON.parse(raw || '{}'); }
    catch { throw new Error('JSON inválido.'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON inválido.');
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(value)) {
      // Nunca aceita userId/user_id vindo do payload.
      if (k === 'userId' || k === 'user_id') continue;
      params.set(k, String(v ?? ''));
    }
    return params;
  }
  const params = new URLSearchParams(raw);
  params.delete('userId');
  params.delete('user_id');
  return params;
}

function parseDay(form) {
  const date = form.get('date') || '';
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date || date > todayLocal()) throw new Error('Data inválida.');
  const day = { date };
  for (const [key, max] of Object.entries({ sleep: 1440, hrv: 500, rest: 250 })) {
    const raw = form.get(key);
    if (raw == null || raw.trim() === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > max) throw new Error('Medição inválida.');
    day[key] = value;
  }
  if (Object.keys(day).length === 1) throw new Error('Informe ao menos uma medição.');
  return day;
}

async function htmlResponse(req, res, html, status = 200) {
  res.setHeader('Vary', 'Accept-Encoding');
  const zipped = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const body = zipped ? await compress(html) : html;
  if (zipped) res.setHeader('Content-Encoding', 'gzip');
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
}

function injectAccountBar(html, account) {
  if (!account) return html;
  const bar = accountBar(account);
  let out = html.replace(/<body\b[^>]*>/i, m => m + bar);
  if (account.csrfToken) {
    const safeCsrf = String(account.csrfToken).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const csrfInput = `<input type="hidden" name="_csrf" value="${safeCsrf}">`;
    out = out.replace(/<form\b[^>]*method=["']?post["']?[^>]*>/gi, m => m + csrfInput);
  }
  return out;
}

function setSessionCookies(req, res, sessionToken, csrfToken) {
  const secure = isSecureRequest(req);
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  appendSetCookie(res, serializeCookie(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true, sameSite: 'Lax', secure, maxAge, path: '/'
  }));
  appendSetCookie(res, serializeCookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false, sameSite: 'Lax', secure, maxAge, path: '/'
  }));
}

function clearSessionCookies(req, res) {
  const secure = isSecureRequest(req);
  appendSetCookie(res, serializeCookie(SESSION_COOKIE_NAME, '', {
    httpOnly: true, sameSite: 'Lax', secure, maxAge: 0, path: '/'
  }));
  appendSetCookie(res, serializeCookie(CSRF_COOKIE_NAME, '', {
    httpOnly: false, sameSite: 'Lax', secure, maxAge: 0, path: '/'
  }));
}

async function createAndSetSession(req, res, userId) {
  const authDb = await getAuthDb();
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 250) || null;
  const ip = clientIp(req);
  await authDb.createSession({ userId, tokenHash, csrfToken, expiresAt, userAgent, ip });
  setSessionCookies(req, res, rawToken, csrfToken);
  return { csrfToken, expiresAt };
}

async function resolveSession(req) {
  const authDb = await getAuthDb();
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashToken(rawToken);
  const found = await authDb.findSessionByTokenHash(tokenHash);
  if (!found) return null;
  return { ...found, tokenHash };
}

async function getUserGarminClientForSync(userId) {
  const authDb = await getAuthDb();
  const cred = await authDb.getGarminCredentials(userId);
  if (!cred) return { cred: null, client: null };
  if (cred.status !== 'connected') return { cred, client: null };
  let plainKey;
  try {
    plainKey = decryptSecret(cred.apiKeyEncrypted);
  } catch {
    logger.error('garmin_decrypt_failed', { userId });
    throw new Error('Não foi possível acessar a credencial Garmin configurada.');
  }
  const client = getUserGarminClient(userId, plainKey, {
    zone: process.env.GARMIN_ZONE || 'America/Sao_Paulo',
    onAuthFailure: async status => {
      const current = await authDb.getGarminCredentials(userId);
      if (!current || current.apiKeyEncrypted !== cred.apiKeyEncrypted) return;
      await authDb.updateGarminStatus(userId, 'expired');
      userSyncState.set(userId, 'expired');
      clearUserGarminClient(userId);
      logger.warn('garmin_token_expired', { userId, status });
    }
  });
  return { cred, client };
}

async function syncUserGarmin(userId, { force = false } = {}) {
  const cached = userDataCache.get(userId);
  if (!force && cached && Date.now() - cached.time < 1800000) return cached.value;
  if (userPendingSync.has(userId)) return userPendingSync.get(userId);

  const task = (async () => {
    const authDb = await getAuthDb();
    const { cred, client } = await getUserGarminClientForSync(userId);
    if (!cred) throw new GarminAuthError('Conta Garmin não conectada.', 400);
    if (cred.status !== 'connected' || !client) {
      throw new GarminAuthError('Reconecte sua conta Garmin.', 401);
    }
    userSyncState.set(userId, 'syncing');
    userSyncCancelled.delete(userId);
    const value = await client.fetchData(period);
    if (userSyncCancelled.has(userId)) {
      const error = new Error('Sincronização cancelada.');
      error.code = 'SYNC_CANCELLED';
      throw error;
    }
    validate(value);
    if (Buffer.byteLength(JSON.stringify(value)) > 16 * 1024 * 1024) {
      throw new Error('Limite de dados excedido.');
    }
    const userStore = await authDb.getUserStore(userId);
    await withUserWriteLock(userId, async () => {
      const current = await authDb.getGarminCredentials(userId);
      if (!current || current.status !== 'connected' || current.apiKeyEncrypted !== cred.apiKeyEncrypted) {
        const error = new GarminAuthError('Conta Garmin alterada durante a sincronização.', 401);
        error.code = 'SYNC_CANCELLED';
        throw error;
      }
      await userStore.saveSnapshot(value);
      await authDb.updateGarminStatus(userId, 'connected', new Date().toISOString());
    });
    userSyncState.set(userId, 'ready');
    userDataCache.set(userId, { time: Date.now(), value });
    // Recálculo de PRs assíncrono usando apenas a credencial do usuário autenticado.
    withUserWriteLock(userId, async () => {
      const current = await authDb.getGarminCredentials(userId);
      if (!current || current.status !== 'connected' || current.apiKeyEncrypted !== cred.apiKeyEncrypted) return;
      await recalculate(userStore, client);
    }).catch(() => {});
    logger.info('garmin_sync_ok', {
      userId,
      days: value.days.length,
      sessions: value.sessions.length,
      battery: value.battery.length
    });
    return value;
  })().catch(async error => {
    if (error.code === 'SYNC_CANCELLED') userSyncState.set(userId, 'idle');
    else if (error instanceof GarminAuthError) {
      try {
        const authDb = await getAuthDb();
        const current = await authDb.getGarminCredentials(userId);
        userSyncState.set(userId, !current ? 'idle' : current.status === 'connected' ? 'idle' : 'expired');
      } catch {
        userSyncState.set(userId, 'expired');
      }
    } else userSyncState.set(userId, 'error');
    throw error;
  }).finally(() => {
    userPendingSync.delete(userId);
  });

  userPendingSync.set(userId, task);
  return task;
}

function maybeStartUserSync(userId, cred) {
  if (!cred || cred.status !== 'connected') return false;
  const cached = userDataCache.get(userId);
  if (cached && Date.now() - cached.time < 1800000) return false;
  const state = userSyncState.get(userId) || 'idle';
  if (state === 'error' || state === 'expired') return false;
  if (!userPendingSync.has(userId)) {
    syncUserGarmin(userId).catch(() => {});
  }
  return true;
}

function disconnectedSource(data) {
  const copy = structuredClone(data);
  copy.source = (copy.source || []).map(s => ({ ...s, status: 'disconnected' }));
  return copy;
}

async function userDashboardData(userId, userStore) {
  const authDb = await getAuthDb();
  const cred = await authDb.getGarminCredentials(userId);
  let base = userStore.latest();
  if (cred?.status === 'connected') {
    try { base = await syncUserGarmin(userId); }
    catch {
      if (base) base = disconnectedSource(base);
    }
  }
  if (!base) base = previewData();
  else if (!cred || cred.status !== 'connected') base = disconnectedSource(base);
  return addManualDays(base, userStore.listDays());
}

export async function handleRequest(req, res) {
  applySecurityHeaders(req, res);
  const urlObj = new URL(req.url, 'http://localhost');
  const path = urlObj.pathname;
  const ip = clientIp(req);

  const json = (status, value, extraHeaders = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
    res.end(JSON.stringify(value));
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  try {
    // ── HEALTHCHECK ──
    if (req.method === 'GET' && path === '/health') {
      try {
        const authDb = await getAuthDb();
        const db = await authDb.healthCheck();
        return json(200, { status: 'ok', db: db.ok ? 'ok' : 'error', driver: db.driver });
      } catch (err) {
        return json(503, { status: 'degraded', db: 'error', error: err?.message?.startsWith('Configure ') ? err.message : 'Banco indisponível.' });
      }
    }

    // ── ASSETS PÚBLICOS ──
    if (req.method === 'GET' && path === '/assets/endurance-hero.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return res.end(heroSvg);
    }
    if (req.method === 'GET' && path === '/assets/ldr-logo.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return res.end(logoSvg);
    }
    if (req.method === 'GET' && path === '/favicon.ico') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return res.end(logoSvg);
    }
    if (req.method === 'GET' && path === '/assets/account-bar.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return res.end(accountBarJs);
    }
    if (req.method === 'GET' && path === '/assets/async-state.js') {
      const asyncStateJs = readFileSync(new URL('./assets/async-state.js', import.meta.url));
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return res.end(asyncStateJs);
    }

    const authDb = await getAuthDb();

    // ── ROTAS PÚBLICAS DE AUTENTICAÇÃO ──
    if (path === '/api/auth/register' && req.method === 'POST') {
      if (!verifyOrigin(req)) return json(403, { error: 'Origem inválida.' });
      const rl = registerLimiter.hit('reg:' + ip);
      if (!rl.allowed) {
        return json(429, { error: 'Muitas tentativas de cadastro. Aguarde alguns instantes.' }, {
          'Retry-After': String(rl.retryAfterSeconds)
        });
      }
      let body;
      try { body = await readJsonBody(req); }
      catch (err) { return json(400, { error: err.message }); }

      const name = sanitizeName(body.name);
      const email = normalizeEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (name.length < 2) return json(400, { error: 'Informe seu nome (mínimo 2 caracteres).' });
      if (!isValidEmail(email)) return json(400, { error: 'E-mail inválido.' });
      const pwError = validatePasswordStrength(password);
      if (pwError) return json(400, { error: pwError });
      if (password !== confirmPassword) return json(400, { error: 'As senhas não coincidem.' });

      const existing = await authDb.findUserByEmail(email);
      if (existing) return json(409, { error: 'Este e-mail já está cadastrado.' });

      const passwordHash = await hashPassword(password);
      let user;
      try {
        user = await authDb.createUser({ email, passwordHash, name, emailVerified: false, status: 'active' });
      } catch (err) {
        if (err.code === 'EMAIL_EXISTS') return json(409, { error: 'Este e-mail já está cadastrado.' });
        throw err;
      }

      const { csrfToken } = await createAndSetSession(req, res, user.id);
      await authDb.logAudit({ userId: user.id, event: 'register', ip, detail: { emailVerified: false } });
      logger.info('auth_register', { userId: user.id, ip });
      return json(201, {
        user: publicUser(user),
        csrfToken,
        emailVerification: 'pending'
      });
    }

    if (path === '/api/auth/login' && req.method === 'POST') {
      if (!verifyOrigin(req)) return json(403, { error: 'Origem inválida.' });
      let body;
      try { body = await readJsonBody(req); }
      catch (err) { return json(400, { error: err.message }); }

      const email = normalizeEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      const keyBucket = `login:${ip}:${email || 'empty'}`;
      const ipBucket = `login-ip:${ip}`;

      const ipCheck = loginLimiterByIp.check(ipBucket);
      if (!ipCheck.allowed) {
        return json(429, { error: 'Muitas tentativas. Aguarde antes de tentar novamente.' }, {
          'Retry-After': String(ipCheck.retryAfterSeconds)
        });
      }
      const keyCheck = loginLimiterByKey.check(keyBucket);
      if (!keyCheck.allowed) {
        return json(429, { error: 'Conta temporariamente bloqueada por excesso de tentativas. Aguarde alguns minutos.' }, {
          'Retry-After': String(keyCheck.retryAfterSeconds)
        });
      }

      const user = email ? await authDb.findUserByEmail(email) : null;
      const hashToCompare = user?.passwordHash || DUMMY_PASSWORD_HASH;
      const valid = await verifyPassword(hashToCompare, password);

      if (!user || !valid || user.status !== 'active') {
        loginLimiterByKey.recordFailure(keyBucket);
        loginLimiterByIp.recordFailure(ipBucket);
        await authDb.logAudit({ userId: user?.id || null, event: 'login_failed', ip });
        logger.warn('auth_login_failed', { ip });
        return json(401, { error: 'E-mail ou senha inválidos.' });
      }

      loginLimiterByKey.recordSuccess(keyBucket);
      const { csrfToken } = await createAndSetSession(req, res, user.id);
      await authDb.logAudit({ userId: user.id, event: 'login_ok', ip });
      logger.info('auth_login_ok', { userId: user.id, ip });
      return json(200, { user: publicUser(user), csrfToken });
    }

    if (path === '/api/auth/forgot' && req.method === 'POST') {
      if (!verifyOrigin(req)) return json(403, { error: 'Origem inválida.' });
      const rl = forgotLimiter.hit('forgot:' + ip);
      if (!rl.allowed) {
        return json(429, { error: 'Muitas solicitações. Aguarde alguns instantes.' }, {
          'Retry-After': String(rl.retryAfterSeconds)
        });
      }
      let body;
      try { body = await readJsonBody(req); }
      catch (err) { return json(400, { error: err.message }); }

      const email = normalizeEmail(body.email);
      const genericMessage = 'Se o e-mail estiver cadastrado, enviaremos instruções válidas por 1 hora.';
      const responsePayload = { ok: true, message: genericMessage };

      if (isValidEmail(email)) {
        const user = await authDb.findUserByEmail(email);
        if (user && user.status === 'active') {
          const rawToken = generateToken(32);
          const expiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();
          await authDb.createPasswordReset({ userId: user.id, tokenHash: hashToken(rawToken), expiresAt });
          await authDb.logAudit({ userId: user.id, event: 'password_reset_requested', ip });
          logger.info('auth_forgot_requested', { userId: user.id, delivery: process.env.SMTP_HOST ? 'smtp' : 'pending_manual' });
          if (process.env.NODE_ENV !== 'production' && process.env.LDR_DEV_RESET_TOKEN === 'true') {
            responsePayload.devResetToken = rawToken;
          }
        }
      }
      return json(200, responsePayload);
    }

    if (path === '/api/auth/reset' && req.method === 'POST') {
      if (!verifyOrigin(req)) return json(403, { error: 'Origem inválida.' });
      let body;
      try { body = await readJsonBody(req); }
      catch (err) { return json(400, { error: err.message }); }

      const token = typeof body.token === 'string' ? body.token.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!token || token.length < 16) return json(400, { error: 'Token inválido ou expirado.' });
      const pwError = validatePasswordStrength(password);
      if (pwError) return json(400, { error: pwError });
      if (password !== confirmPassword) return json(400, { error: 'As senhas não coincidem.' });

      const consumed = await authDb.consumePasswordReset(hashToken(token));
      if (!consumed) return json(400, { error: 'Token inválido ou expirado.' });

      const newHash = await hashPassword(password);
      await authDb.updateUserPassword(consumed.userId, newHash);
      await authDb.deleteAllUserSessions(consumed.userId);
      await authDb.logAudit({ userId: consumed.userId, event: 'password_reset_completed', ip });
      logger.info('auth_reset_ok', { userId: consumed.userId });
      return json(200, { ok: true });
    }

    // ── TELA DE LOGIN ──
    if (req.method === 'GET' && path === '/login') {
      const existingSession = await resolveSession(req);
      if (existingSession && !urlObj.searchParams.get('reset')) {
        res.writeHead(302, { Location: '/' });
        return res.end();
      }
      return htmlResponse(req, res, loginPage());
    }

    // ── MIDDLEWARE DE AUTENTICAÇÃO OBRIGATÓRIA ──
    const auth = await resolveSession(req);
    const isApi = path.startsWith('/api/');
    if (!auth) {
      if (isApi) return json(401, { error: 'Autenticação necessária.' });
      res.writeHead(302, { Location: '/login' });
      return res.end();
    }

    const user = auth.user;
    const session = auth.session;

    // Bloqueia tentativa explícita de consultar outro usuário via query string (?userId=...).
    const requestedUserId = urlObj.searchParams.get('userId') || urlObj.searchParams.get('user_id');
    if (requestedUserId && requestedUserId !== user.id) {
      logger.warn('cross_user_access_blocked', { userId: user.id, path, ip });
      return json(403, { error: 'Acesso negado.' });
    }

    // Bloqueia rotas estilo /api/users/:id/* para outros usuários.
    const userPathMatch = path.match(/^\/api\/users\/([^/]+)/);
    if (userPathMatch && userPathMatch[1] !== user.id) {
      logger.warn('cross_user_path_blocked', { userId: user.id, path, ip });
      return json(403, { error: 'Acesso negado.' });
    }

    // Proteção CSRF para rotas autenticadas que alteram estado.
    const isMutating = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method);
    if (isMutating && !verifyOrigin(req)) {
      logger.warn('origin_rejected', { userId: user.id, path, origin: req.headers.origin || null, host: req.headers.host || null });
      return json(403, { error: 'Origem da requisição não permitida.' });
    }

    // ── ROTAS DE SESSÃO AUTENTICADAS ──
    if (path === '/api/auth/me' && req.method === 'GET') {
      const cred = await authDb.getGarminCredentials(user.id);
      return json(200, {
        user: publicUser(user),
        garmin: publicGarminStatus(cred),
        csrfToken: session.csrfToken
      });
    }

    if (path === '/api/auth/logout' && req.method === 'POST') {
      if (!verifyCsrf(req, session)) return json(403, { error: 'Token CSRF inválido.' });
      await authDb.deleteSessionByTokenHash(auth.tokenHash);
      clearUserGarminClient(user.id);
      clearSessionCookies(req, res);
      await authDb.logAudit({ userId: user.id, event: 'logout', ip });
      logger.info('auth_logout', { userId: user.id });
      return json(200, { ok: true });
    }

    // ── ROTAS GARMIN INDIVIDUAIS ──
    if (path === '/api/garmin/status' && req.method === 'GET') {
      const cred = await authDb.getGarminCredentials(user.id);
      return json(200, publicGarminStatus(cred));
    }

    if (path === '/api/garmin/connect' && req.method === 'POST') {
      let body;
      try { body = await readJsonBody(req); }
      catch (err) { return json(400, { error: err.message }); }
      if (!verifyCsrf(req, session, body._csrf)) return json(403, { error: 'Token CSRF inválido.' });

      const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
      if (apiKey.length < 8 || apiKey.length > 512) {
        return json(400, { error: 'Personal API Key da Garmin inválida.' });
      }
      let verified;
      try {
        verified = await verifyGarminApiKey(apiKey, process.env.GARMIN_ZONE || 'America/Sao_Paulo');
      } catch (err) {
        const status = err instanceof GarminAuthError ? (err.status === 400 ? 400 : 401) : 502;
        logger.warn('garmin_connect_failed', { userId: user.id, status });
        return json(status, { error: status === 502 ? 'Garmin indisponível no momento.' : 'Chave Garmin inválida ou sem permissão.' });
      }

      const apiKeyEncrypted = encryptSecret(apiKey);
      const apiKeyLast4 = apiKey.slice(-4);
      const saved = await withUserWriteLock(user.id, async () => {
        const credential = await authDb.upsertGarminCredentials({
          userId: user.id,
          apiKeyEncrypted,
          apiKeyLast4,
          garminUserId: verified.garminUserId,
          status: 'connected'
        });
        clearUserGarminClient(user.id);
        userDataCache.delete(user.id);
        userSyncState.set(user.id, 'idle');
        return credential;
      });
      await authDb.logAudit({
        userId: user.id,
        event: 'garmin_connected',
        ip,
        detail: { apiKeyMasked: maskSecret(apiKey) }
      });
      logger.info('garmin_connected', { userId: user.id, apiKeyMasked: maskSecret(apiKey) });
      return json(200, publicGarminStatus(saved));
    }

    if (path === '/api/garmin/connect' && req.method === 'DELETE') {
      if (!verifyCsrf(req, session)) return json(403, { error: 'Token CSRF inválido.' });
      const deleteData = urlObj.searchParams.get('deleteData') === 'true';
      await withUserWriteLock(user.id, async () => {
        await authDb.deleteGarminCredentials(user.id);
        clearUserGarminClient(user.id);
        userDataCache.delete(user.id);
        userSyncState.set(user.id, 'idle');
        if (deleteData) {
          await authDb.saveUserData(user.id, emptyUserPayload());
          await authDb.evictUser(user.id);
        }
      });
      await authDb.logAudit({ userId: user.id, event: 'garmin_disconnected', ip, detail: { deleteData } });
      logger.info('garmin_disconnected', { userId: user.id, deleteData });
      return json(200, { ok: true, status: 'disconnected', dataDeleted: deleteData });
    }

    if (path === '/api/garmin/sync' && req.method === 'POST') {
      if (!verifyCsrf(req, session)) return json(403, { error: 'Token CSRF inválido.' });
      try {
        const synced = await syncUserGarmin(user.id, { force: true });
        const cred = await authDb.getGarminCredentials(user.id);
        return json(200, {
          ok: true,
          ...publicGarminStatus(cred),
          counts: {
            days: synced.days.length,
            sessions: synced.sessions.length,
            battery: synced.battery.length
          }
        });
      } catch (error) {
        if (error.code === 'SYNC_CANCELLED') {
          return json(409, { error: error.message, status: 'cancelled' });
        }
        if (error instanceof GarminAuthError) {
          const code = error.status === 400 ? 400 : 401;
          return json(code, { error: error.message, status: code === 401 ? 'expired' : 'disconnected' });
        }
        return json(503, { error: 'Não foi possível sincronizar com a Garmin agora.' });
      }
    }
    if (path === '/api/garmin/sync/cancel' && req.method === 'POST') {
      if (!verifyCsrf(req, session)) return json(403, { error: 'Token CSRF inválido.' });
      userSyncCancelled.add(user.id);
      userSyncState.set(user.id, 'idle');
      return json(200, { ok: true, cancelled: true });
    }

    // ── ISOLAMENTO DE DADOS POR USER ID ──
    const userStore = await authDb.getUserStore(user.id);
    const cred = await authDb.getGarminCredentials(user.id);
    const garminInfo = publicGarminStatus(cred);
    const accountCtx = { user, garmin: garminInfo, csrfToken: session.csrfToken };

    if (path.startsWith('/api/goals')) {
      if (req.method === 'GET' && (path === '/api/goals' || path === '/api/goals/progress')) {
        if (cred?.status === 'connected') { try { await syncUserGarmin(user.id); } catch {} }
        return json(200, goalResults(userStore, todayLocal()));
      }
      if (req.method === 'POST' && path === '/api/goals') {
        try {
          const form = await formBody(req);
          if (!verifyCsrf(req, session, form.get('_csrf'))) return json(403, { error: 'Token CSRF inválido.' });
          const result = await withUserWriteLock(user.id, async () => {
            const goal = parseAdvancedGoal(form, userStore.prs());
            const existing = findDuplicateActiveGoal(userStore.goals(), goal);
            if (existing) return { id: existing.id, deduplicated: true };
            return { id: await userStore.saveGoal(goal) };
          });
          return json(201, result);
        } catch (error) { return json(400, { error: error.message }); }
      }
      const match = path.match(/^\/api\/goals\/([1-9]\d*)$/);
      if (match && ['PATCH', 'DELETE'].includes(req.method)) {
        try {
          const id = goalId(match[1]);
          let found = true;
          if (req.method === 'DELETE') {
            if (!verifyCsrf(req, session)) return json(403, { error: 'Token CSRF inválido.' });
            await withUserWriteLock(user.id, async () => {
              found = Boolean(userStore.goals().find(g => g.id === id));
              if (found) await userStore.archiveGoal(id, true);
            });
          } else {
            const incoming = await formBody(req);
            if (!verifyCsrf(req, session, incoming.get('_csrf'))) return json(403, { error: 'Token CSRF inválido.' });
            await withUserWriteLock(user.id, async () => {
              const previous = userStore.goals().find(g => g.id === id);
              if (!previous) { found = false; return; }
              const form = new URLSearchParams(Object.entries(previous).map(([k, v]) => [k, String(v ?? '')]));
              for (const [k, v] of incoming) {
                if (k === '_csrf') continue;
                form.set(({ startDate: 'start', endDate: 'end' })[k] || k, v);
              }
              await userStore.saveGoal(parseAdvancedGoal(form, userStore.prs(), previous), id);
            });
          }
          if (!found) return json(404, { error: 'Meta não encontrada.' });
          return json(200, { ok: true });
        } catch (error) { return json(400, { error: error.message }); }
      }
    }

    if (path === '/api/prs' && req.method === 'GET') {
      return json(200, { marks: userStore.prs(), best: bestMarks(userStore.prs()) });
    }
    if (path === '/api/prs/recalculate' && req.method === 'POST') {
      if (!verifyCsrf(req, session)) return json(403, { error: 'Token CSRF inválido.' });
      try {
        const { cred: currentCred, client } = await getUserGarminClientForSync(user.id);
        if (!client) return json(400, { error: 'Conecte sua conta Garmin primeiro.' });
        const result = await withUserWriteLock(user.id, async () => {
          const current = await authDb.getGarminCredentials(user.id);
          if (!current || current.status !== 'connected' || current.apiKeyEncrypted !== currentCred?.apiKeyEncrypted) return null;
          return recalculate(userStore, client);
        });
        if (!result) return json(401, { error: 'Reconecte sua conta Garmin.' });
        return json(200, result);
      } catch (err) {
        if (err instanceof GarminAuthError) return json(401, { error: 'Reconecte sua conta Garmin.' });
        return json(503, { error: 'Não foi possível consultar as atividades Garmin.' });
      }
    }

    if (path === '/recordes' && req.method === 'POST') {
      let form;
      try {
        form = await formBody(req);
        if (!verifyCsrf(req, session, form.get('_csrf'))) return json(403, { error: 'Token CSRF inválido.' });
        if (form.get('action') === 'save') {
          const mark = manualPr(form);
          if (mark.date > todayLocal()) throw new Error('A data não pode estar no futuro.');
          await withUserWriteLock(user.id, () => userStore.savePr(mark));
        } else if (form.get('action') === 'discard') {
          await withUserWriteLock(user.id, () => userStore.discardPr(form.get('id')));
        } else if (form.get('action') === 'recalculate') {
          const { cred: currentCred, client } = await getUserGarminClientForSync(user.id);
          if (!client) throw new Error('Conecte sua conta Garmin antes de recalcular.');
          const result = await withUserWriteLock(user.id, async () => {
            const current = await authDb.getGarminCredentials(user.id);
            if (!current || current.status !== 'connected' || current.apiKeyEncrypted !== currentCred?.apiKeyEncrypted) {
              throw new GarminAuthError('Reconecte sua conta Garmin.', 401);
            }
            return recalculate(userStore, client);
          });
          const html = injectAccountBar(prsPage(userStore, todayLocal(), {
            notice: 'Recálculo concluído. ' + result.scanned + ' atividades processadas e ' + result.failed + ' indisponíveis.'
          }), accountCtx);
          return htmlResponse(req, res, html);
        } else throw new Error('Ação inválida.');
        res.writeHead(303, { Location: '/recordes' }); return res.end();
      } catch (error) {
        const html = injectAccountBar(prsPage(userStore, todayLocal(), { error: error.message, form }), accountCtx);
        return htmlResponse(req, res, html, 400);
      }
    }

    if (path === '/metas' && req.method === 'POST') {
      let form;
      try {
        form = await formBody(req);
        if (!verifyCsrf(req, session, form.get('_csrf'))) return json(403, { error: 'Token CSRF inválido.' });
        const action = form.get('action');
        if (action === 'save') {
          await withUserWriteLock(user.id, async () => {
            const id = form.get('id') ? goalId(form.get('id')) : undefined;
            const previous = id ? userStore.goals().find(g => g.id === id) : undefined;
            if (id && !previous) throw new Error('Meta não encontrada.');
            const goal = parseAdvancedGoal(form, userStore.prs(), previous);
            if (!id) {
              const existing = findDuplicateActiveGoal(userStore.goals(), goal);
              if (existing) return;
            }
            await userStore.saveGoal(goal, id);
          });
        } else if (action === 'archive' || action === 'restore' || action === 'achieve') {
          await withUserWriteLock(user.id, async () => {
            const id = goalId(form.get('id'));
            if (action === 'achieve') await userStore.achieveGoal(id);
            else await userStore.archiveGoal(id, action === 'archive');
          });
        } else throw new Error('Ação inválida.');
        res.writeHead(303, { Location: '/metas' });
        return res.end();
      } catch (error) {
        const html = injectAccountBar(goalsPage(userStore, todayLocal(), {
          error: error.message, form: form?.get('action') === 'save' ? form : undefined
        }), accountCtx);
        return htmlResponse(req, res, html, 400);
      }
    }

    if (path === '/registros' && req.method === 'POST') {
      try {
        const form = await formBody(req);
        if (!verifyCsrf(req, session, form.get('_csrf'))) return json(403, { error: 'Token CSRF inválido.' });
        if (form.get('action') === 'profile') {
          const name = (form.get('nickname') || '').trim();
          if (!name || name.length > 60) throw new Error('Apelido inválido.');
          await withUserWriteLock(user.id, () => userStore.saveProfile(name));
        } else if (form.get('action') === 'day') {
          const day = parseDay(form);
          await withUserWriteLock(user.id, () => userStore.saveDay(day));
        } else throw new Error('Ação inválida.');
        res.writeHead(303, { Location: '/registros' });
        return res.end();
      } catch (error) {
        const html = injectAccountBar(recordsPage(userStore.profile(), userStore.listDays(), todayLocal(), { error: error.message }), accountCtx);
        return htmlResponse(req, res, html, 400);
      }
    }

    if (req.method !== 'GET') return json(405, { error: 'Método não permitido.' });

    if (path === '/registros') {
      const html = injectAccountBar(recordsPage(userStore.profile(), userStore.listDays(), todayLocal()), accountCtx);
      return htmlResponse(req, res, html);
    }
    if (path === '/metas') {
      if (cred?.status === 'connected') { try { await syncUserGarmin(user.id); } catch {} }
      const edit = urlObj.searchParams.get('editar');
      let editId;
      let editError;
      if (edit) {
        try {
          editId = goalId(edit);
          if (!userStore.goals().some(g => g.id === editId && !g.archived)) {
            editId = undefined;
            editError = 'Meta não encontrada.';
          }
        } catch (err) { editError = err.message; }
      }
      const html = injectAccountBar(goalsPage(userStore, todayLocal(), {
        editId,
        error: editError,
        suggest: urlObj.searchParams.has('sugestao')
      }), accountCtx);
      return htmlResponse(req, res, html, editError ? 400 : 200);
    }
    if (path === '/recordes') {
      const q = urlObj.searchParams;
      const html = injectAccountBar(prsPage(userStore, todayLocal(), {
        sport: q.get('sport') || 'running',
        distance: q.has('distance') ? Number(q.get('distance')) : 5000,
        months: q.get('months') || 'all'
      }), accountCtx);
      return htmlResponse(req, res, html);
    }
    if (path === '/api/sync-status') {
      return json(200, { status: userSyncState.get(user.id) || 'idle', garmin: garminInfo });
    }
    if (path === '/preview' && cred?.status === 'connected') {
      res.writeHead(302, { Location: '/' });
      return res.end();
    }
    if (path === '/preview') {
      const combined = addManualDays(previewData(), userStore.listDays());
      return htmlResponse(req, res, render(combined.data, { manual: combined.used > 0, account: accountCtx }));
    }
    if (path === '/api/status') {
      if (!cred) return json(503, { error: 'Conecte sua conta Garmin.' });
      if (cred.status !== 'connected') return json(401, { error: 'Reconecte sua conta Garmin.', status: cred.status });
      try {
        const { client } = await getUserGarminClientForSync(user.id);
        if (!client) return json(401, { error: 'Reconecte sua conta Garmin.', status: cred.status });
        await client.connectionStatus();
        return json(200, { connected: true, status: 'connected', apiKeyMasked: garminInfo.apiKeyMasked, lastSyncAt: garminInfo.lastSyncAt });
      } catch (err) {
        if (err instanceof GarminAuthError) return json(401, { error: 'Reconecte sua conta Garmin.', status: 'expired' });
        return json(503, { error: 'Garmin indisponível.' });
      }
    }
    if (path === '/api/dados') {
      return json(200, (await userDashboardData(user.id, userStore)).data);
    }
    if (path === '/') {
      if (urlObj.searchParams.get('sync') === 'retry' && userSyncState.get(user.id) === 'error') {
        userSyncState.set(user.id, 'idle');
      }
      const syncing = maybeStartUserSync(user.id, cred);
      const state = userSyncState.get(user.id) || 'idle';
      const latest = userStore.latest();
      let base = latest || previewData();
      if (latest && (cred?.status !== 'connected' || state === 'error' || state === 'expired')) {
        base = disconnectedSource(base);
      }
      const combined = addManualDays(base, userStore.listDays());
      return htmlResponse(req, res, render(combined.data, {
        manual: combined.used > 0,
        syncing,
        syncError: state === 'error',
        goals: goalResults(userStore, todayLocal()),
        account: accountCtx
      }));
    }
    return json(404, { error: 'Página não encontrada.' });
  } catch (error) {
    logger.error('request_error', { method: req.method, path, message: error?.message });
    return json(500, { error: error.message?.startsWith('Configure ') ? error.message : 'Não foi possível concluir a operação.' });
  }
}

export default handleRequest;

const server = createServer(handleRequest);
if (!process.env.VERCEL) {
  await getAuthDb();
  const host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => console.log('LDR disponível na porta ' + server.address().port));

  async function shutdown() {
    server.close();
    try {
      const db = await getAuthDb();
      await db.close();
    } catch {}
    process.exit(0);
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
