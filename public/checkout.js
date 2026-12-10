const form = document.querySelector('#checkout');
const statusLine = document.querySelector('#checkout-status');
const requestId = crypto.randomUUID();

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  statusLine.textContent = 'در حال اتصال به درگاه…';
  const mobile = form.elements.mobile.value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/[\s-]/g, '');
  try {
    const response = await fetch('/api/store?action=checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: form.dataset.slug, priceToman: Number(form.dataset.price), mobile, requestId })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    window.location.assign(data.url);
  } catch (error) {
    statusLine.textContent = error.message || 'اتصال به درگاه انجام نشد.';
    button.disabled = false;
  }
});
