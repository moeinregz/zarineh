const menu = document.querySelector('.menu');
const nav = document.querySelector('#nav');

function setMenu(open) {
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') === 'false'));
nav.addEventListener('click', event => {
  if (event.target.closest('a')) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});

const filters = document.querySelectorAll('[data-filter]');
const products = document.querySelector('.products');
let selected = 'all';

function applyFilter() {
  products.querySelectorAll('[data-kind]').forEach(card => {
    const wasHidden = card.hidden;
    card.hidden = selected !== 'all' && card.dataset.kind !== selected;
    card.classList.toggle('arriving', wasHidden && !card.hidden);
  });
}

filters.forEach(filter => filter.addEventListener('click', () => {
  selected = filter.dataset.filter;
  filters.forEach(button => button.setAttribute('aria-pressed', String(button === filter)));
  applyFilter();
  if (liveCatalog) refreshCatalog();
}));

const catalogStatus = document.querySelector('#catalog-status');
const catalogDescription = document.querySelector('#catalog-description');
const catalogMore = document.querySelector('#catalog-more');
const categoryNames = Object.fromEntries([...filters].map(button => [button.dataset.filter, button.textContent]));
const formatter = new Intl.NumberFormat('fa-IR');
let liveCatalog = false;
let nextPage = null;
let catalogRequest;

function renderProduct(product) {
  const card = document.createElement('article');
  card.dataset.kind = product.category;
  const link = document.createElement('a');
  link.className = 'product';
  link.href = '/products/' + encodeURIComponent(product.slug);
  const image = document.createElement('img');
  image.src = product.image;
  image.alt = '';
  image.width = 360;
  image.height = 420;
  image.loading = 'lazy';
  const info = document.createElement('span');
  info.className = 'product-info';
  const text = document.createElement('span');
  const category = document.createElement('small');
  category.textContent = categoryNames[product.category];
  const title = document.createElement('strong');
  title.textContent = product.title;
  const price = document.createElement('small');
  price.textContent = product.available ? formatter.format(product.priceToman) + ' تومان' : 'ناموجود';
  const arrow = document.createElement('i');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '↖';
  text.append(category, title, price);
  info.append(text, arrow);
  link.append(image, info);
  card.append(link);
  return card;
}

async function refreshCatalog(append = false) {
  catalogRequest?.abort();
  const controller = new AbortController();
  catalogRequest = controller;
  catalogMore.disabled = true;
  try {
    const params = new URLSearchParams({ action: 'catalog', category: selected });
    if (append && nextPage) params.set('after', nextPage);
    const response = await fetch('/api/store?' + params, { signal: controller.signal });
    if (response.status === 404 && !liveCatalog) return;
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (controller.signal.aborted || !data.configured) return;
    liveCatalog = true;
    catalogDescription.textContent = 'زیورآلات را بر اساس نوع محصول ببین.';
    if (!append) products.replaceChildren();
    products.append(...data.products.map(renderProduct));
    nextPage = data.next;
    catalogMore.hidden = !nextPage;
    catalogStatus.textContent = products.children.length ? '' : 'هنوز محصولی در این دسته منتشر نشده است.';
  } catch (error) {
    if (controller.signal.aborted) return;
    if (!append) products.replaceChildren();
    catalogMore.hidden = true;
    catalogStatus.textContent = 'گالری در دسترس نیست. لطفاً صفحه را دوباره بارگذاری کنید.';
  } finally {
    if (!controller.signal.aborted) catalogMore.disabled = false;
  }
}

catalogMore.addEventListener('click', () => refreshCatalog(true));
refreshCatalog();

const descriptions = [
  'دو نوار صیقلی روی هم می‌نشینند و خطی نرم دور انگشت می‌سازند.',
  'زنجیری ظریف با آویز دایره‌ای کوچک که می‌توان آن را کنار زنجیرهای دیگر هم پوشید.',
  'یک جفت گوشواره حلقه‌ای با انحنای نرم و سطح صیقلی.',
  'دستبندی با خطوط تاب‌خورده که از هر زاویه بازتاب متفاوتی دارد.'
];
const dialog = document.querySelector('#details');
const photo = document.querySelector('#product-photo');
document.querySelectorAll('[data-product]').forEach(button => button.addEventListener('click', () => {
  const name = button.querySelector('strong').textContent;
  document.querySelector('#product-name').textContent = name;
  document.querySelector('#product-description').textContent = descriptions[button.dataset.product];
  photo.src = button.querySelector('img').src;
  photo.alt = name;
  dialog.showModal();
}));
dialog.querySelector('.close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});

const giftLink = document.querySelector('[data-show-category]');
giftLink.addEventListener('click', () => {
  document.querySelector(`[data-filter="${giftLink.dataset.showCategory}"]`).click();
});

if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const reveals = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.remove('waiting');
        reveals.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll('[data-reveal]').forEach(section => {
    if (section.getBoundingClientRect().top > innerHeight) section.classList.add('waiting');
    reveals.observe(section);
  });
}
