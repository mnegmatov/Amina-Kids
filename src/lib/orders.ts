import { isSupabaseConfigured } from './supabase';
import { CartItem, OrderDetails } from '../types';

/**
 * Totals as returned by the server (`create_order_secure`), not as computed
 * by CheckoutPage's own math. The RPC recalculates every number from
 * `products.price` — the client's figures are only ever a preview shown
 * before submitting, never what gets written to `orders`.
 */
export interface OrderTotals {
  subtotal: number;
  discountAmount: number;
  deliveryAmount: number;
  totalAmount: number;
}

export class OrderPrivacyChangedError extends Error {
  constructor() {
    super('Подтвердите действующую политику конфиденциальности и отправьте заказ ещё раз.');
  }
}

export class OrderTotalChangedError extends Error {
  constructor(readonly totals: OrderTotals) {
    super('Сумма заказа изменилась. Подтвердите новый итог.');
  }
}

const pendingRequests = new Map<string, string>();

async function getRequestKey(payload: object): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
  const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `amina.checkout.${fingerprint}`;
}

function getRequestId(key: string): string {
  try {
    const savedId = sessionStorage.getItem(key);
    if (savedId) return savedId;
  } catch {
    // In-memory retries still work when storage is unavailable.
  }

  const id = pendingRequests.get(key) ?? crypto.randomUUID();
  pendingRequests.set(key, id);
  try {
    sessionStorage.setItem(key, id);
  } catch {
    // Keep the ID in memory until the order is acknowledged.
  }
  return id;
}

function clearRequest(key: string) {
  pendingRequests.delete(key);
  try {
    sessionStorage.removeItem(key);
  } catch {
    // There may be no stored ID.
  }
}

function readRevisedTotals(details: string | null): OrderTotals {
  const totals: OrderTotals | null = JSON.parse(details ?? 'null');
  if (!totals || ![totals.subtotal, totals.discountAmount, totals.deliveryAmount, totals.totalAmount]
    .every((amount) => Number.isFinite(amount) && amount >= 0)) {
    throw new Error('Сервер не вернул новую сумму заказа. Попробуйте ещё раз.');
  }
  return totals;
}

export interface CreateOrderResult {
  trackingToken?: string;
  orderId: string;
  totals: OrderTotals;
}

interface CreateOrderSecureRow {
  tracking_token?: string;
  order_id: string;
  subtotal: number;
  discount_amount: number;
  delivery_amount: number;
  total_amount: number;
}

interface PostgrestErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

/**
 * Maps Supabase PostgREST / PostgreSQL error objects to clear, user-friendly messages.
 */
function formatRpcError(error: PostgrestErrorLike): string {
  const code = error.code;
  const msg = error.message || '';

  if (code === '42702') {
    return 'Внутренняя ошибка схемы checkout. Администратору нужно проверить SQL-обновление checkout.';
  }

  if (code === '42883' || code === 'PGRST202') {
    return 'Оформление заказа временно недоступно. Попробуйте позже или свяжитесь с нами.';
  }

  if (code === '42501') {
    return 'Сервис оформления заказа не настроен. Администратору нужно проверить приватный доступ checkout для серверной функции.';
  }

  if (code === 'PGRST301' || code === 'PGRST303') {
    return 'Срок действия сессии истёк или возникла ошибка авторизации. Пожалуйста, обновите страницу.';
  }

  if (msg) {
    return msg;
  }

  return 'Не удалось оформить заказ. Пожалуйста, попробуйте ещё раз или свяжитесь с нами.';
}

/**
 * Creates an order through the same-origin server function. It verifies
 * Turnstile before invoking the private `create_order_secure` RPC.
 *
 * The server recomputes subtotal/discount/delivery/total from the
 * authoritative product prices and the promo-code rules; nothing price-
 * related from the browser is trusted or written as-is. Customer
 * find-or-create also happens inside that function (as SECURITY DEFINER),
 * so this client no longer touches `customers` directly — see
 * supabase-customers-policies.sql for why that matters.
 *
 * Requires supabase-checkout-retries-and-total.sql to have been run in Supabase.
 * Throws on any failure. Callers must not show a success state unless this
 * resolves without throwing.
 */
export async function createOrder(
  cartItems: CartItem[],
  details: OrderDetails,
  expectedTotal: number,
  privacyPolicyVersion: string | null = null,
  turnstileToken = '',
): Promise<CreateOrderResult> {
  if (cartItems.length === 0) {
    throw new Error('Корзина пуста');
  }

  const fullName = details.fullName.trim();
  const phone = details.phone.trim();
  const city = details.city.trim();
  const phoneDigits = phone.replace(/\D/g, '');

  if (!fullName) {
    throw new Error('Укажите имя получателя');
  }
  if (fullName.length > 200) {
    throw new Error('Имя получателя слишком длинное (максимум 200 символов)');
  }
  if (!phone || phoneDigits.length < 7) {
    throw new Error('Укажите корректный номер телефона (не менее 7 цифр)');
  }
  if (!city) {
    throw new Error('Укажите город доставки');
  }

  const validDelivery = ['courier', 'pickup', 'showroom'];
  if (!validDelivery.includes(details.deliveryMethod)) {
    throw new Error('Некорректный способ доставки');
  }

  const validPayment = ['card', 'cash'];
  if (!validPayment.includes(details.paymentMethod)) {
    throw new Error('Некорректный способ оплаты');
  }

  if (!isSupabaseConfigured) {
    console.error('[createOrder] Supabase is not configured (missing or placeholder environment variables).');
    throw new Error(
      'Сервер заказов временно недоступен (не настроено подключение к базе данных). Пожалуйста, свяжитесь с нами по телефону или в WhatsApp.'
    );
  }
  if (!turnstileToken) {
    throw new Error('Подтвердите проверку безопасности и попробуйте ещё раз.');
  }

  const items = cartItems.map((item) => {
    const qty = Math.round(Number(item.quantity));
    if (isNaN(qty) || qty <= 0 || qty > 100) {
      throw new Error(`Некорректное количество товара «${item.product.name}» (от 1 до 100).`);
    }
    return {
      product_id: item.product.id,
      color_name: item.selectedColor.name,
      color_hex: item.selectedColor.hex,
      size: item.selectedSize,
      quantity: qty,
    };
  });

  // Keep the same request ID when the order data is unchanged, including
  // after a lost response or a revised quote. The quote is not order identity.
  items.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right), 'en'));
  const payload = {
    p_full_name: fullName,
    p_phone: phone,
    p_email: details.email.trim() || null,
    p_city: city,
    p_address: details.address.trim() || null,
    p_delivery_method: details.deliveryMethod,
    p_payment_method: details.paymentMethod,
    p_comment: details.comment?.trim() || null,
    p_promo_code: details.promoCode?.trim().toUpperCase() || null,
    p_items: items,
  };
  const requestKey = await getRequestKey(payload);
  const requestId = getRequestId(requestKey);

  try {
    const response = await fetch('/api/create-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        p_request_id: requestId,
        p_expected_total: expectedTotal,
        p_privacy_policy_version: privacyPolicyVersion,
        turnstile_token: turnstileToken,
      }),
    });
    const body = await response.json().catch(() => null) as {
      data?: CreateOrderSecureRow[] | CreateOrderSecureRow;
      error?: PostgrestErrorLike;
    } | null;
    const error = body?.error;
    const data = body?.data;

    if (!response.ok && !error) {
      throw new Error('Оформление заказа временно недоступно. Попробуйте позже.');
    }

    if (error?.code === 'AM002') throw new OrderPrivacyChangedError();

    if (error?.code === 'AM001') {
      throw new OrderTotalChangedError(readRevisedTotals(error.details));
    }

    if (error) {
      console.error('[createOrder] Supabase RPC returned error:', {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      const userMessage = formatRpcError(error);
      const customErr = new Error(userMessage);
      (customErr as unknown as { code?: string; details?: string | null }).code = error.code;
      (customErr as unknown as { code?: string; details?: string | null }).details = error.details;
      throw customErr;
    }

    const row = (Array.isArray(data) ? data[0] : data) as CreateOrderSecureRow | undefined;

    if (!row) {
      throw new Error('Не удалось оформить заказ: сервер не вернул подтверждение.');
    }

    clearRequest(requestKey);
    return {
      trackingToken: row.tracking_token,
      orderId: row.order_id,
      totals: {
        subtotal: row.subtotal,
        discountAmount: row.discount_amount,
        deliveryAmount: row.delivery_amount,
        totalAmount: row.total_amount,
      },
    };
  } catch (err: unknown) {
    if (err instanceof Error) {
      // Check for network/fetch failures (e.g. Safari "Load failed" or Chrome "Failed to fetch")
      const lower = err.message.toLowerCase();
      if (
        lower === 'load failed' ||
        lower.includes('failed to fetch') ||
        lower.includes('networkerror') ||
        lower.includes('fetch failed') ||
        err.name === 'TypeError'
      ) {
        console.error('[createOrder] Network request failed:', err);
        throw new Error(
          'Не удалось связаться с сервером базы данных (ошибка сети). Проверьте интернет-соединение или настройки Supabase URL/ключа.'
        );
      }
      throw err;
    }
    console.error('[createOrder] Unexpected non-Error exception:', err);
    throw new Error('Произошла непредвиденная ошибка при отправке заказа. Попробуйте ещё раз.');
  }
}
