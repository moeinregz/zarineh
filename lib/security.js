import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { httpError, origin } from './catalog.js';

const cookieName = 'zarineh_admin';
const sessionSeconds = 8 * 60 * 60;
const digest = value => createHash('sha256').update(value).digest();
export const equal = (a, b) => timingSafeEqual(digest(a), digest(b));

function credentials() {
  const { ADMIN_PASSWORD: password, SESSION_SECRET: secret } = process.env;
  if (!password || password.length < 16 || !secret || secret.length < 32) {
    throw httpError(503, 'دسترسی مدیریت تنظیم نشده است.');
  }
  return { password, secret };
}

function signature(expiry) {
  const { password, secret } = credentials();
  return createHmac('sha256', secret).update(digest(password)).update(expiry).digest('base64url');
}

export function checkOrigin(req) {
  if (req.headers.origin !== origin()) throw httpError(403, 'مبدأ درخواست معتبر نیست.');
}

export function authenticate(req) {
  const session = (req.headers.cookie || '').split(/;\s*/).find(value => value.startsWith(cookieName + '='));
  const [expiry, sig] = (session?.slice(cookieName.length + 1) || '').split('.');
  if (!sig || !/^\d{10}$/.test(expiry) || Number(expiry) <= Date.now() / 1000 || !equal(sig, signature(expiry))) {
    throw httpError(401, 'ابتدا وارد پنل شوید.');
  }
}

export function setSession(res, password) {
  let value = '';
  let maxAge = 0;
  if (password !== undefined) {
    const expected = credentials().password;
    if (typeof password !== 'string' || password.length > 512 || !equal(password, expected)) {
      throw httpError(401, 'رمز ورود درست نیست.');
    }
    const expiry = String(Math.floor(Date.now() / 1000) + sessionSeconds);
    value = expiry + '.' + signature(expiry);
    maxAge = sessionSeconds;
  }
  const secure = origin().startsWith('https:') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${cookieName}=${value}; Path=/api/store; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`);
}

export async function limit(db, req, action, max, seconds) {
  const forwarded = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] : null;
  const address = forwarded || req.socket.remoteAddress || 'unknown';
  const id = action + ':' + digest(String(address)).toString('hex');
  const window = Math.floor(Date.now() / (seconds * 1000));
  const result = await db.collection('rateLimits').findOneAndUpdate({ _id: id }, [{
    $set: { window, count: { $cond: [{ $eq: ['$window', window] }, { $add: ['$count', 1] }, 1] } }
  }], { upsert: true, returnDocument: 'after' });
  if (result.count > max) throw httpError(429, 'تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.');
}

export async function readJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw httpError(415, 'فرمت درخواست پشتیبانی نمی‌شود.');
  if (Number(req.headers['content-length']) > 12000) throw httpError(413, 'درخواست بیش از حد بزرگ است.');
  try {
    if (req.body !== undefined) {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (JSON.stringify(body).length > 12000) throw httpError(413, 'درخواست بیش از حد بزرگ است.');
      return body;
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 12000) throw httpError(413, 'درخواست بیش از حد بزرگ است.');
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    if (error.status) throw error;
    throw httpError(400, 'بدنه‌ی درخواست معتبر نیست.');
  }
}
