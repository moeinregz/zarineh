import { MongoClient } from 'mongodb';

export const categories = { ring: 'انگشتر', necklace: 'گردنبند', earrings: 'گوشواره', bracelet: 'دستبند' };
export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function origin(env = process.env) {
  const deploymentHost = env.VERCEL_ENV === 'production'
    ? env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL
    : env.VERCEL_URL;
  const fallback = deploymentHost ? 'https://' + deploymentHost : 'http://localhost:3000';
  return new URL(env.APP_ORIGIN || fallback).origin;
}
let connection;

export function database() {
  if (!process.env.MONGODB_URI) throw httpError(503, 'پایگاه داده تنظیم نشده است.');
  if (!connection) {
    const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, maxPoolSize: 10 });
    connection = client.connect().then(() => client.db(process.env.MONGODB_DB || 'zarineh')).catch(async error => {
      connection = undefined;
      await client.close().catch(() => {});
      throw error;
    });
  }
  return connection;
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function productInput(input) {
  const { slug, title, description, category, image, priceToman, active, available } = input || {};
  if (typeof slug !== 'string' || slug.length > 72 || !slugPattern.test(slug) ||
      typeof title !== 'string' || !title.trim() || title.length > 120 ||
      typeof description !== 'string' || !description.trim() || description.length > 4000 ||
      !Object.hasOwn(categories, category) ||
      !Number.isSafeInteger(priceToman) || priceToman < 100 || priceToman > 1_000_000_000_000 ||
      typeof active !== 'boolean' || typeof available !== 'boolean' ||
      typeof image !== 'string' || image.length > 2048) {
    throw httpError(400, 'مشخصات محصول را بررسی کنید.');
  }
  let imageUrl;
  try {
    imageUrl = new URL(image);
    if (imageUrl.protocol !== 'https:' || imageUrl.username || imageUrl.password) throw new Error();
  } catch {
    throw httpError(400, 'نشانی عکس باید یک لینک مستقیم HTTPS باشد.');
  }
  return { slug, title: title.trim(), description: description.trim(), category, image: imageUrl.href, priceToman, active, available };
}

export function publicProduct(row) {
  const { _id: slug, title, description, category, image, priceToman, available, updatedAt } = row;
  return { slug, title, description, category, image, priceToman, priceRial: priceToman * 10, available, updatedAt,
    url: origin() + '/products/' + slug };
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}
