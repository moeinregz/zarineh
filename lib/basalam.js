import { httpError } from './catalog.js';

const endpoint = 'https://openapi.basalam.com';
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;

export function basalamConfig() {
  const vendor = Number(process.env.BASALAM_VENDOR_ID);
  const token = process.env.BASALAM_ACCESS_TOKEN;
  const unit = process.env.BASALAM_PRICE_UNIT;
  if (!positiveInteger(vendor) || !token || !['IRR', 'IRT'].includes(unit)) return null;
  return { vendor, token, unit };
}

async function call(config, path, method, transport, payload) {
  const response = await transport(endpoint + path, {
    method,
    headers: { Authorization: 'Bearer ' + config.token, Accept: 'application/json',
      ...(payload && { 'Content-Type': 'application/json' }) },
    ...(payload && { body: JSON.stringify(payload) }),
    signal: AbortSignal.timeout(8000),
    redirect: 'error'
  });
  if (!response.ok) throw Object.assign(httpError(502, 'باسلام درخواست را نپذیرفت. دسترسی، دسته و مشخصات محصول را در پنل باسلام بررسی کنید.'), {
    rejected: [400, 401, 403, 404, 422, 429].includes(response.status)
  });
  return response.json();
}

export async function syncBasalam(db, config, product, input, transport = fetch) {
  const { categoryId, photoId, weightGrams, packageGrams, stock, existingId } = input;
  if (![categoryId, photoId, weightGrams, packageGrams].every(positiveInteger) || packageGrams < weightGrams ||
      !Number.isSafeInteger(stock) || stock < 0 || (!product.available && stock !== 0) ||
      (existingId != null && !positiveInteger(existingId))) {
    throw httpError(400, 'شناسه‌های باسلام، وزن و موجودی را بررسی کنید.');
  }
  const transitions = db.collection('basalamProducts');
  const key = config.vendor + ':' + product._id;
  const saved = await transitions.findOne({ _id: key });
  if (saved?.state === 'sending') throw httpError(409, 'ارسال دیگری برای این محصول در حال اجراست.');
  if (saved?.remoteId && existingId && saved.remoteId !== existingId) throw httpError(409, 'محصول به شناسه دیگری متصل است.');
  if (saved?.state === 'uncertain' && !existingId && !saved.remoteId) {
    throw httpError(409, 'نتیجه ارسال قبلی مشخص نیست. در پنل باسلام شناسه محصول ثبت‌شده را پیدا و وارد کنید.');
  }

  const remoteId = saved?.remoteId || existingId;
  if (existingId && !saved?.remoteId) {
    const linked = await call(config, '/v1/products/' + existingId, 'GET', transport);
    if (linked?.id !== existingId || linked?.vendor?.id !== config.vendor || linked?.sku !== product._id) {
      throw httpError(400, 'محصول باسلام باید متعلق به همین غرفه و دارای شناسه SKU یکسان باشد.');
    }
  }

  if (saved) {
    const locked = await transitions.updateOne({ _id: key, state: saved.state, revision: saved.revision },
      { $set: { state: 'sending' }, $inc: { revision: 1 } });
    if (!locked.modifiedCount) throw httpError(409, 'ارسال دیگری برای این محصول آغاز شده است.');
  } else {
    try {
      await transitions.insertOne({ _id: key, state: 'sending', revision: 1 });
    } catch (error) {
      if (error.code === 11000) throw httpError(409, 'ارسال دیگری برای این محصول آغاز شده است.');
      throw error;
    }
  }

  try {
    const path = remoteId ? '/v1/products/' + remoteId : '/v1/vendors/' + config.vendor + '/products';
    const result = await call(config, path, remoteId ? 'PATCH' : 'POST', transport, {
      name: product.title, description: product.description, category_id: categoryId, photo: photoId,
      primary_price: product.priceToman * (config.unit === 'IRR' ? 10 : 1),
      weight: weightGrams, package_weight: packageGrams, stock, sku: product._id,
      ...(remoteId ? {} : { status: 3790, unit_quantity: 1, unit_type: 6310 })
    });
    const id = result?.id;
    if (!positiveInteger(id) || (remoteId && id !== remoteId)) throw httpError(502, 'شناسه محصول در پاسخ باسلام معتبر نبود.');
    await transitions.updateOne({ _id: key }, { $set: { state: 'synced', remoteId: id, updatedAt: new Date() } });
    return { id, created: !remoteId };
  } catch (error) {
    await transitions.updateOne({ _id: key }, { $set: {
      state: error.rejected || remoteId ? 'retry' : 'uncertain',
      ...(remoteId && { remoteId })
    } });
    throw error.status ? error : httpError(502, 'پاسخ باسلام دریافت نشد. وضعیت محصول را در پنل باسلام بررسی کنید.');
  }
}
