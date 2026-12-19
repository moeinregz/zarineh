import { httpError } from './catalog.js';

const authorityPattern = /^[A-Za-z0-9]{36}$/;
export const validAuthority = value => typeof value === 'string' && authorityPattern.test(value);

export function gatewayConfig() {
  const mode = process.env.ZARINPAL_MODE;
  const merchant = process.env.ZARINPAL_MERCHANT_ID;
  if (!['sandbox', 'production'].includes(mode) ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(merchant || '')) return null;
  if (mode === 'production' && !process.env.APP_ORIGIN?.startsWith('https://')) return null;
  return { merchant, host: mode === 'sandbox' ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com' };
}

async function callGateway(config, endpoint, payload, transport) {
  const response = await transport(config.host + '/pg/v4/payment/' + endpoint + '.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ merchant_id: config.merchant, ...payload }),
    signal: AbortSignal.timeout(8000)
  });
  const result = await response.json();
  if (response.status >= 500) throw httpError(502, 'پاسخ درگاه پرداخت در دسترس نیست.');
  return result?.data;
}

export async function requestPayment(config, order, callbackUrl, transport = fetch) {
  const data = await callGateway(config, 'request', {
    amount: order.amountRial,
    currency: 'IRR',
    description: 'خرید از آتی گلد - ' + order.title,
    callback_url: callbackUrl,
    metadata: { mobile: order.mobile }
  }, transport);
  if (data?.code !== 100 || !validAuthority(data.authority)) throw httpError(502, 'درگاه درخواست پرداخت را نپذیرفت.');
  return data.authority;
}

export async function verifyPayment(config, order, transport = fetch) {
  const data = await callGateway(config, 'verify', {
    amount: order.amountRial,
    authority: order.authority
  }, transport);
  if (data?.code !== 100 && data?.code !== 101) return null;
  return Number.isSafeInteger(data.ref_id) && data.ref_id > 0 ? String(data.ref_id) : null;
}
