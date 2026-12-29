import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual
} from 'node:crypto';
import argon2 from 'argon2';

const DEV_EPHEMERAL_ENCRYPTION_KEY = randomBytes(32);
let warnedMissingEncryptionKey = false;

export function parseEncryptionKey(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^[0-9a-f]{64}$/i.test(trimmed)) return Buffer.from(trimmed, 'hex');
  try {
    const decoded = Buffer.from(trimmed, 'base64');
    if (decoded.length === 32) return decoded;
  } catch {}
  return null;
}

export function getEncryptionKey(env = process.env) {
  const raw = env.ENCRYPTION_KEY;
  if (raw) {
    const parsed = parseEncryptionKey(raw);
    if (!parsed) throw new Error('ENCRYPTION_KEY inválida. Use 32 bytes em hex (64 caracteres) ou base64.');
    return parsed;
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('Configure ENCRYPTION_KEY (32 bytes em hex ou base64) no ambiente de produção.');
  }
  if (!warnedMissingEncryptionKey) {
    warnedMissingEncryptionKey = true;
    console.warn('[AVISO] ENCRYPTION_KEY ausente; usando chave efêmera apenas para desenvolvimento/testes.');
  }
  return DEV_EPHEMERAL_ENCRYPTION_KEY;
}

export function encryptSecret(plaintext, env = process.env) {
  if (typeof plaintext !== 'string' || !plaintext.trim()) {
    throw new Error('Valor inválido para criptografia.');
  }
  const key = getEncryptionKey(env);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload, env = process.env) {
  if (typeof payload !== 'string') throw new Error('Segredo criptografado inválido.');
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Formato de segredo criptografado inválido.');
  const [, ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey(env);
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');
  if (iv.length !== 12 || authTag.length !== 16) throw new Error('Metadados de criptografia inválidos.');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function maskSecret(value) {
  if (typeof value !== 'string' || value.trim().length === 0) return '';
  const trimmed = value.trim();
  if (trimmed.length <= 4) return '****';
  return '****' + trimmed.slice(-4);
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('A senha deve ter pelo menos 8 caracteres.');
  }
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1
  });
}

export async function verifyPassword(passwordHash, password) {
  if (typeof passwordHash !== 'string' || typeof password !== 'string' || !passwordHash || !password) {
    return false;
  }
  try {
    return await argon2.verify(passwordHash, password);
  } catch {
    return false;
  }
}

export function generateToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(token) {
  if (typeof token !== 'string' || !token) throw new Error('Token inválido.');
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function newId() {
  return randomUUID();
}
