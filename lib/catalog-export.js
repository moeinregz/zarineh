import { categories, publicProduct } from './catalog.js';

const header = 'sku,title,description,category,price_toman,price_rial,available,image_url,product_url';

function csvCell(value) {
  const text = String(value ?? '');
  // Keep text fields from becoming formulas when the CSV is opened in a spreadsheet.
  const safe = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function catalogCsv(rows) {
  const data = rows.map(row => {
    const product = publicProduct(row);
    return [
      product.slug, product.title, product.description, categories[product.category],
      product.priceToman, product.priceRial, product.available ? 1 : 0, product.image, product.url
    ].map(csvCell).join(',');
  });
  return '\uFEFF' + [header, ...data, ''].join('\r\n');
}
