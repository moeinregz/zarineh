const login = document.querySelector('#login');
const dashboard = document.querySelector('#dashboard');
const statusLine = document.querySelector('#status');
const editor = document.querySelector('#editor');
const list = document.querySelector('#products');
const ordersList = document.querySelector('#orders');
const basalamForm = document.querySelector('#basalam');
const more = document.querySelector('#more');
const labels = { starting: 'در حال شروع', request_failed: 'خطای درخواست درگاه', pending: 'در انتظار تأیید', paid: 'پرداخت‌شده' };
const fa = new Intl.NumberFormat('fa-IR');
let next = null;
let editing = false;

async function api(action, method = 'GET', body, cursor = '') {
  const params = new URLSearchParams({ action, ...(cursor && { after: cursor }) });
  const result = await fetch('/api/store?' + params, {
    method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  const data = await result.json();
  if (!result.ok) throw Object.assign(new Error(data.error), { status: result.status });
  return data;
}

function edit(product) {
  editing = Boolean(product);
  editor.reset();
  editor.elements.slug.readOnly = editing;
  document.querySelector('#editor-title').textContent = editing ? 'ویرایش محصول' : 'افزودن محصول';
  if (!product) return;
  for (const key of ['slug', 'title', 'description', 'category', 'image', 'priceToman']) editor.elements[key].value = product[key];
  editor.elements.active.checked = product.active;
  editor.elements.available.checked = product.available;
  basalamForm.elements.slug.value = product.slug;
  editor.elements.title.focus();
}

async function loadProducts(append = false) {
  const data = await api('admin-products', 'GET', null, append ? next : '');
  if (!append) list.replaceChildren();
  if (!append && !data.products.length) list.textContent = 'هنوز محصولی ثبت نشده است.';
  for (const product of data.products) {
    const row = document.createElement('li');
    row.textContent = product.title + ' · ' + fa.format(product.priceToman) + ' تومان · ' + (product.active ? 'منتشرشده' : 'پیش‌نویس');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'ویرایش';
    button.addEventListener('click', () => edit(product));
    row.append(button);
    list.append(row);
  }
  document.querySelector('#basalam-panel').hidden = !data.basalamConfigured;
  document.querySelector('#basalam-form-link').hidden = !data.basalamConfigured;
  document.querySelector('#basalam-config-status').textContent = data.basalamConfigured
    ? 'تنظیمات سرور ثبت شده. محصول را از فرم ارسال به باسلام بفرست.'
    : 'برای فعال شدن فرم ارسال، دسترسی باسلام و شناسه غرفه را در تنظیمات سرور وارد کن.';
  next = data.next;
  more.hidden = !next;
}

async function loadOrders() {
  const { orders } = await api('admin-orders');
  ordersList.replaceChildren();
  if (!orders.length) ordersList.textContent = 'هنوز سفارشی ثبت نشده است.';
  for (const order of orders) {
    const row = document.createElement('li');
    const date = new Date(order.createdAt).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });
    row.textContent = [date, order.title, order.mobile, fa.format(order.amountRial / 10) + ' تومان',
      labels[order.status] || order.status, order.reference].filter(Boolean).join(' · ');
    ordersList.append(row);
  }
}

function report(error) {
  if (error.status === 401) {
    dashboard.hidden = true;
    login.hidden = false;
  }
  statusLine.textContent = error.message || 'خطا در برقراری ارتباط.';
}

async function show() {
  await loadProducts();
  dashboard.hidden = false;
  login.hidden = true;
  await loadOrders();
}

login.addEventListener('submit', async event => {
  event.preventDefault();
  const button = login.querySelector('button');
  button.disabled = true;
  try {
    await api('login', 'POST', { password: login.elements.password.value });
    login.reset();
    statusLine.textContent = '';
    await show();
  } catch (error) {
    report(error);
  } finally {
    button.disabled = false;
  }
});

editor.addEventListener('submit', async event => {
  event.preventDefault();
  const button = editor.querySelector('[type=submit], button:not([type])');
  button.disabled = true;
  try {
    const data = Object.fromEntries(new FormData(editor));
    data.priceToman = Number(data.priceToman);
    data.active = editor.elements.active.checked;
    data.available = editor.elements.available.checked;
    await api('admin-products', editing ? 'PUT' : 'POST', data);
    statusLine.textContent = 'محصول ذخیره شد.';
    edit();
    await loadProducts();
  } catch (error) {
    report(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#new').addEventListener('click', () => edit());
more.addEventListener('click', async () => {
  more.disabled = true;
  try { await loadProducts(true); } catch (error) { report(error); } finally { more.disabled = false; }
});
document.querySelector('#logout').addEventListener('click', async () => {
  try {
    await api('logout', 'POST');
    dashboard.hidden = true;
    login.hidden = false;
    list.replaceChildren();
    ordersList.replaceChildren();
    edit();
    basalamForm.reset();
    document.querySelector('#basalam-status').textContent = '';
    statusLine.textContent = 'از پنل خارج شدید.';
  } catch (error) { report(error); }
});

show().catch(error => {
  if (error.status === 401) login.hidden = false;
  else report(error);
});

basalamForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = basalamForm.querySelector('button');
  const output = document.querySelector('#basalam-status');
  const data = Object.fromEntries(new FormData(basalamForm));
  for (const key of ['categoryId', 'photoId', 'weightGrams', 'packageGrams', 'stock']) data[key] = Number(data[key]);
  data.existingId = data.existingId ? Number(data.existingId) : null;
  button.disabled = true;
  output.textContent = 'در حال ارسال…';
  try {
    const result = await api('basalam', 'POST', data);
    output.textContent = (result.created ? 'پیش‌نویس ثبت شد. شناسه باسلام: ' : 'محصول به‌روزرسانی شد. شناسه باسلام: ') + result.id;
  } catch (error) {
    if (error.status === 401) report(error);
    output.textContent = error.message || 'ارسال انجام نشد.';
  } finally {
    button.disabled = false;
  }
});
