import test from 'node:test';
import assert from 'node:assert/strict';
import { origin, productInput, publicProduct } from '../lib/catalog.js';
import { requestPayment, verifyPayment } from '../lib/gateway.js';
import { syncBasalam } from '../lib/basalam.js';

const product = { _id: 'ring-test', title: 'انگشتر', description: 'توضیحات',
  category: 'ring', image: 'https://example.com/ring.webp', priceToman: 1250000, active: true, available: true };

test('catalog validates photos and exposes explicit currency units', () => {
  assert.throws(() => productInput({ ...product, slug: product._id, image: 'javascript:alert(1)' }), { status: 400 });
  assert.throws(() => productInput({ ...product, slug: product._id, priceToman: '100' }), { status: 400 });
  assert.equal(productInput({ ...product, slug: product._id }).priceToman, 1250000);
  assert.equal(publicProduct(product).priceRial, 12500000);
  assert.equal(Object.hasOwn(publicProduct(product), 'active'), false);
});

test('Zarinpal uses the snapshotted rial amount and accepts already verified references', async () => {
  const config = { merchant: 'test-merchant', host: 'https://sandbox.zarinpal.com' };
  const authority = 'A' + '1'.repeat(35);
  const order = { title: product.title, mobile: '09120000000', amountRial: 12500000, authority };
  const callback = 'https://example.com/callback';
  const transport = async (url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.amount, order.amountRial);
    if (url.endsWith('request.json')) {
      assert.equal(body.currency, 'IRR');
      assert.equal(body.callback_url, callback);
      return Response.json({ data: { code: 100, authority } });
    }
    assert.equal(body.authority, authority);
    return Response.json({ data: { code: 101, ref_id: 4411 } });
  };
  assert.equal(await requestPayment(config, order, callback, transport), authority);
  assert.equal(await verifyPayment(config, order, transport), '4411');
  assert.equal(await verifyPayment(config, order, async () => Response.json({ data: { code: -50 } })), null);
});

test('Basalam creates a draft and patches its saved remote ID on another send', async () => {
  let link;
  const db = { collection: () => ({
    findOne: async () => link,
    insertOne: async row => { link = row; },
    updateOne: async (_query, update) => { Object.assign(link, update.$set); return { modifiedCount: 1 }; }
  }) };
  const config = { vendor: 32, token: 'test', unit: 'IRR' };
  const input = { categoryId: 1, photoId: 2, weightGrams: 3, packageGrams: 8, stock: 1 };
  const seen = [];
  const transport = async (url, options) => {
    const data = JSON.parse(options.body);
    seen.push([url, options.method, data.status, data.primary_price]);
    return Response.json({ id: 74 });
  };
  assert.deepEqual(await syncBasalam(db, config, product, input, transport), { id: 74, created: true });
  assert.deepEqual(await syncBasalam(db, config, product, input, transport), { id: 74, created: false });
  assert.deepEqual(seen, [
    ['https://openapi.basalam.com/v1/vendors/32/products', 'POST', 3790, 12500000],
    ['https://openapi.basalam.com/v1/products/74', 'PATCH', undefined, 12500000]
  ]);
});

test('Vercel uses its production or preview host and honours the explicit origin', () => {
  const environment = { VERCEL_URL: 'preview.vercel.app', VERCEL_PROJECT_PRODUCTION_URL: 'shop.vercel.app' };
  assert.equal(origin({ ...environment, VERCEL_ENV: 'production' }), 'https://shop.vercel.app');
  assert.equal(origin({ ...environment, VERCEL_ENV: 'preview' }), 'https://preview.vercel.app');
  assert.equal(origin({ ...environment, APP_ORIGIN: 'https://zarineh.example/' }), 'https://zarineh.example');
  assert.equal(origin({}), 'http://localhost:3000');
});
