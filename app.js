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
const cards = document.querySelectorAll('[data-kind]');
filters.forEach(filter => filter.addEventListener('click', () => {
  filters.forEach(button => button.setAttribute('aria-pressed', String(button === filter)));
  cards.forEach(card => {
    const wasHidden = card.hidden;
    card.hidden = filter.dataset.filter !== 'all' && card.dataset.kind !== filter.dataset.filter;
    card.classList.toggle('arriving', wasHidden && !card.hidden);
  });
}));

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
