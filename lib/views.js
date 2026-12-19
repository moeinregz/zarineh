import { categories, escapeHtml as e } from './catalog.js';
const fa = new Intl.NumberFormat('fa-IR');

export function page(title, content, { script = '', canonical = '', data = null } = {}) {
  const structured = data ? '<script type="application/ld+json">' + JSON.stringify(data).replace(/</g, '\\u003c') + '</script>' : '';
  return `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(title)} | آتی گلد</title>
  ${canonical ? `<link rel="canonical" href="${e(canonical)}">` : '<meta name="robots" content="noindex">'}
  <meta property="og:site_name" content="آتی گلد">
  <link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/shop.css">${structured}
  <body><header class="header"><div class="wrap bar"><a class="brand" href="/">✧ آتی گلد</a><a href="/#collection">بازگشت به گالری</a></div></header>
  <main class="wrap shop-page">${content}</main>${script ? `<script src="${script}" defer></script>` : ''}</body></html>`;
}

export function productPage(product, paymentReady) {
  const p = product;
  const purchase = p.available && paymentReady ? `<form id="checkout" data-slug="${e(p.slug)}" data-price="${p.priceToman}"><label>شماره موبایل برای پیگیری سفارش<input name="mobile" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" required></label>
    <p>پس از پرداخت، هماهنگی تحویل از طریق همین شماره انجام می‌شود.</p><button class="button gold">پرداخت و ثبت سفارش</button><p role="status" id="checkout-status"></p></form>` :
    `<p>${p.available ? 'پرداخت آنلاین فعلاً فعال نیست.' : 'این محصول فعلاً موجود نیست.'}</p>`;
  return page(p.title, `<article class="product-page"><img src="${e(p.image)}" alt="${e(p.title)}"><div>
    <p class="eyebrow">${e(categories[p.category])}</p><h1>${e(p.title)}</h1><p class="product-description">${e(p.description)}</p>
    <p class="price">${fa.format(p.priceToman)} تومان</p>${purchase}</div></article>`, {
    script: p.available && paymentReady ? '/checkout.js' : '',
    canonical: p.url,
    data: { '@context': 'https://schema.org', '@type': 'Product', sku: p.slug, name: p.title, description: p.description,
      image: p.image, category: categories[p.category], offers: { '@type': 'Offer', url: p.url, price: p.priceRial,
      priceCurrency: 'IRR', seller: { '@type': 'Organization', name: 'آتی گلد' }, availability: 'https://schema.org/' + (p.available ? 'InStock' : 'OutOfStock') } }
  });
}
