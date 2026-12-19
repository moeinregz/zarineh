import { catalogCsv } from '../lib/catalog-export.js';
import { basalamConfig, syncBasalam } from '../lib/basalam.js';
import { categories, database, escapeHtml, httpError, origin, productInput, publicProduct, slugPattern } from '../lib/catalog.js';
import { gatewayConfig, requestPayment, validAuthority, verifyPayment } from '../lib/gateway.js';
import { authenticate, checkOrigin, limit, readJson, setSession } from '../lib/security.js';
import { page, productPage } from '../lib/views.js';

const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function send(res, status, data, type = 'application/json') {
  res.statusCode = status;
  res.setHeader('Content-Type', type + '; charset=utf-8');
  res.end(type === 'application/json' ? JSON.stringify(data) : data);
}

async function listProducts(db, params, admin) {
  const after = params.get('after');
  const query = admin ? {} : { active: true };
  const category = params.get('category');
  if (!admin && category && category !== 'all') {
    if (!Object.hasOwn(categories, category)) throw httpError(400, 'دسته معتبر نیست.');
    query.category = category;
  }
  if (after) {
    if (after.length > 72 || !slugPattern.test(after)) throw httpError(400, 'شناسه صفحه معتبر نیست.');
    query._id = { $gt: after };
  }
  const rows = await db.collection('products').find(query).sort({ _id: 1 }).limit(101).toArray();
  const next = rows.length > 100 ? rows[99]._id : null;
  return { products: rows.slice(0, 100).map(row => admin ? { ...publicProduct(row), active: row.active } : publicProduct(row)), next };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const params = new URL(req.url, 'http://localhost').searchParams;
  const action = params.get('action') || 'catalog';
  const method = req.method;
  const isPage = action === 'product' || action === 'return';
  try {
    if (method === 'POST' || method === 'PUT') checkOrigin(req);

    if (action === 'catalog' && method === 'GET') {
      if (!process.env.MONGODB_URI) return send(res, 200, { configured: false, products: [], next: null });
      return send(res, 200, { configured: true, ...await listProducts(await database(), params, false) });
    }

    if (action === 'login' && method === 'POST') {
      const db = await database();
      await limit(db, req, 'login', 8, 900);
      const body = await readJson(req);
      setSession(res, body?.password ?? null);
      return send(res, 200, { ok: true });
    }

    if (action === 'logout' && method === 'POST') {
      setSession(res);
      return send(res, 200, { ok: true });
    }

    if (action === 'catalog-export' && method === 'GET') {
      authenticate(req);
      const rows = await (await database()).collection('products').find({ active: true }).sort({ _id: 1 }).toArray();
      res.setHeader('Content-Disposition', 'attachment; filename="ati-gold-catalog.csv"');
      return send(res, 200, catalogCsv(rows), 'text/csv');
    }

    if (action === 'basalam' && method === 'POST') {
      authenticate(req);
      const config = basalamConfig();
      if (!config) throw httpError(503, 'دسترسی باسلام تنظیم نشده است.');
      const input = await readJson(req);
      if (typeof input?.slug !== 'string' || input.slug.length > 72 || !slugPattern.test(input.slug)) {
        throw httpError(400, 'شناسه محصول معتبر نیست.');
      }
      const db = await database();
      const product = await db.collection('products').findOne({ _id: input.slug });
      if (!product) throw httpError(404, 'ابتدا محصول را در آتی گلد ثبت کنید.');
      return send(res, 200, await syncBasalam(db, config, product, input));
    }

    if (action === 'admin-products' || action === 'admin-orders') {
      authenticate(req);
      const db = await database();
      if (action === 'admin-orders' && method === 'GET') {
        const orders = await db.collection('orders').find({}, { projection: { authority: 0, merchant: 0, host: 0 } })
          .sort({ createdAt: -1 }).limit(50).toArray();
        return send(res, 200, { orders });
      }
      if (action === 'admin-products' && method === 'GET') return send(res, 200, { ...await listProducts(db, params, true), basalamConfigured: Boolean(basalamConfig()) });
      if (action === 'admin-products' && (method === 'POST' || method === 'PUT')) {
        const { slug, ...product } = productInput(await readJson(req));
        const values = { ...product, updatedAt: new Date() };
        const collection = db.collection('products');
        if (method === 'POST') {
          try {
            await collection.insertOne({ _id: slug, ...values });
          } catch (error) {
            if (error.code === 11000) throw httpError(409, 'این شناسه از قبل ثبت شده است.');
            throw error;
          }
        } else {
          const result = await collection.updateOne({ _id: slug }, { $set: values });
          if (!result.matchedCount) throw httpError(404, 'محصول پیدا نشد.');
        }
        return send(res, method === 'POST' ? 201 : 200, { ok: true });
      }
    }

    if (action === 'product' && method === 'GET') {
      const slug = params.get('slug') || '';
      if (slug.length > 72 || !slugPattern.test(slug)) throw httpError(404, 'محصول پیدا نشد.');
      const row = await (await database()).collection('products').findOne({ _id: slug, active: true });
      if (!row) throw httpError(404, 'محصول پیدا نشد.');
      return send(res, 200, productPage(publicProduct(row), Boolean(gatewayConfig())), 'text/html');
    }

    if (action === 'sitemap' && method === 'GET') {
      const rows = process.env.MONGODB_URI ? await (await database()).collection('products')
        .find({ active: true }, { projection: { _id: 1 } }).limit(49999).toArray() : [];
      const urls = [origin() + '/', ...rows.map(row => origin() + '/products/' + row._id)];
      return send(res, 200, '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        urls.map(url => '<url><loc>' + escapeHtml(url) + '</loc></url>').join('') + '</urlset>', 'application/xml');
    }

    if (action === 'checkout' && method === 'POST') {
      const config = gatewayConfig();
      if (!config) throw httpError(503, 'درگاه پرداخت تنظیم نشده است.');
      const { slug, mobile, requestId, priceToman } = await readJson(req) || {};
      if (typeof slug !== 'string' || slug.length > 72 || !slugPattern.test(slug) ||
          typeof requestId !== 'string' || typeof mobile !== 'string' || !/^09[0-9]{9}$/.test(mobile) || !idPattern.test(requestId)) {
        throw httpError(400, 'شناسه محصول یا شماره موبایل معتبر نیست.');
      }
      const db = await database();
      await limit(db, req, 'checkout', 20, 900);
      const orders = db.collection('orders');
      const existing = await orders.findOne({ _id: requestId });
      if (existing) {
        if (existing.status === 'pending' && existing.slug === slug && existing.mobile === mobile && existing.merchant === config.merchant && existing.host === config.host) {
          return send(res, 200, { url: config.host + '/pg/StartPay/' + existing.authority });
        }
        throw httpError(409, 'این درخواست قبلاً ثبت شده است. وضعیت آن را بررسی کنید.');
      }
      const product = await db.collection('products').findOne({ _id: slug, active: true, available: true });
      if (!product) throw httpError(409, 'این محصول فعلاً قابل خرید نیست.');
      if (product.priceToman !== priceToman) throw httpError(409, 'قیمت محصول تغییر کرده است. صفحه را تازه کنید.');
      const order = { _id: requestId, slug, title: product.title, mobile, amountRial: product.priceToman * 10,
        status: 'starting', merchant: config.merchant, host: config.host, createdAt: new Date() };
      try {
        await orders.insertOne(order);
      } catch (error) {
        if (error.code === 11000) throw httpError(409, 'این درخواست در حال پردازش است.');
        throw error;
      }
      let authority;
      try {
        const callback = origin() + '/api/store?action=return&order=' + requestId;
        authority = await requestPayment(config, order, callback);
      } catch {
        await orders.updateOne({ _id: requestId }, { $set: { status: 'request_failed' } });
        throw httpError(502, 'ارتباط با درگاه برقرار نشد. صفحه را تازه کنید و دوباره تلاش کنید.');
      }
      await orders.updateOne({ _id: requestId }, { $set: { authority, status: 'pending' } });
      return send(res, 200, { url: config.host + '/pg/StartPay/' + authority });
    }

    if (action === 'return' && method === 'GET') {
      const id = params.get('order') || '';
      const authority = params.get('Authority');
      if (!idPattern.test(id) || !validAuthority(authority)) throw httpError(400, 'شناسه پرداخت معتبر نیست.');
      const orders = (await database()).collection('orders');
      const order = await orders.findOne({ _id: id, authority });
      if (!order) throw httpError(404, 'سفارش پیدا نشد.');
      if (order.status !== 'paid') {
        if (params.get('Status') !== 'OK') throw httpError(400, 'پرداخت تأیید نشده است.');
        const config = gatewayConfig();
        if (!config || config.host !== order.host || config.merchant !== order.merchant) {
          throw httpError(503, 'تنظیمات تأیید پرداخت در دسترس نیست.');
        }
        const reference = await verifyPayment(config, order);
        if (!reference) throw httpError(400, 'درگاه هنوز پرداخت را تأیید نکرده است.');
        await orders.updateOne({ _id: id, authority, status: 'pending' },
          { $set: { status: 'paid', reference, paidAt: new Date() } });
        const paid = await orders.findOne({ _id: id, authority, status: 'paid' });
        if (!paid) throw httpError(409, 'ثبت پرداخت تکمیل نشد.');
        order.reference = paid.reference;
      }
      return send(res, 200, page('پرداخت تأیید شد', '<h1>پرداخت تأیید شد</h1><p>شماره پیگیری درگاه: ' +
        escapeHtml(order.reference) + '</p>'), 'text/html');
    }

    return send(res, 404, { error: 'مسیر پیدا نشد.' });
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) console.error('Ati Gold handler failure', action, error.name, error.code);
    const message = error.status ? error.message : 'امکان انجام درخواست وجود ندارد. دوباره تلاش کنید.';
    return isPage ? send(res, status, page('خطا', '<h1>' + escapeHtml(message) + '</h1>'), 'text/html')
      : send(res, status, { error: message });
  }
}
