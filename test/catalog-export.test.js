import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogCsv } from '../lib/catalog-export.js';

test('CSV preserves Persian text and quotes, and prevents spreadsheet formula execution', () => {
  const csv = catalogCsv([{ _id: 'ring', title: '=1+2', description: 'انگشتر، "طلا"\nدست‌ساز',
    category: 'ring', image: 'https://example.com/image.jpg', priceToman: 1250000, available: true }]);
  assert.ok(csv.startsWith('\uFEFFsku,'));
  assert.ok(csv.includes('"\'=1+2"'));
  assert.ok(csv.includes('"انگشتر، ""طلا""\nدست‌ساز"'));
  assert.ok(csv.includes('"1250000","12500000","1"'));
  assert.ok(csv.includes('/products/ring"'));
});
