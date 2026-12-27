import { describeAdminError } from '../../lib/adminErrors';
import { supabase } from '../../lib/supabase';

export type OrderStatus = 'pending' | 'confirmed' | 'packing' | 'shipped' | 'delivered' | 'cancelled';

export interface AdminOrder {
  id: string;
  customer_id: string | null;
  full_name: string;
  phone: string;
  email: string | null;
  city: string;
  address: string | null;
  delivery_method: string;
  payment_method: string;
  comment: string | null;
  promo_code: string | null;
  privacy_policy_version: string | null;
  privacy_accepted_at: string | null;
  subtotal: number;
  discount_amount: number;
  delivery_amount: number;
  total_amount: number;
  status: OrderStatus;
  created_at: string;
}

export interface AdminOrderItem {
  id: number | string;
  order_id: string;
  product_id: string;
  product_name: string;
  color_name: string;
  color_hex: string;
  size: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Новый',
  confirmed: 'Подтверждён',
  packing: 'Собирается',
  shipped: 'Отправлен',
  delivered: 'Доставлен',
  cancelled: 'Отменён',
};

export const ORDER_STATUS_OPTIONS = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];

export const DELIVERY_LABELS: Record<string, string> = {
  courier: 'Курьер',
  pickup: 'Самовывоз',
  showroom: 'Шоурум',
};

export const PAYMENT_LABELS: Record<string, string> = {
  card: 'Карта',
  cash: 'Наличные',
};

function normalizeOrder(row: Record<string, unknown>): AdminOrder {
  return {
    id: String(row.id),
    customer_id: row.customer_id ? String(row.customer_id) : null,
    full_name: String(row.full_name ?? ''),
    phone: String(row.phone ?? ''),
    email: row.email ? String(row.email) : null,
    city: String(row.city ?? ''),
    address: row.address ? String(row.address) : null,
    delivery_method: String(row.delivery_method ?? ''),
    payment_method: String(row.payment_method ?? ''),
    comment: row.comment ? String(row.comment) : null,
    promo_code: row.promo_code ? String(row.promo_code) : null,
    privacy_policy_version: row.privacy_policy_version ? String(row.privacy_policy_version) : null,
    privacy_accepted_at: row.privacy_accepted_at ? String(row.privacy_accepted_at) : null,
    subtotal: Number(row.subtotal ?? 0),
    discount_amount: Number(row.discount_amount ?? 0),
    delivery_amount: Number(row.delivery_amount ?? 0),
    total_amount: Number(row.total_amount ?? 0),
    status: String(row.status ?? 'pending') as OrderStatus,
    created_at: String(row.created_at ?? ''),
  };
}

export async function fetchAdminOrders(): Promise<AdminOrder[]> {
  const orders: AdminOrder[] = [];
  let cursor: AdminOrder | undefined;
  while (true) {
    const query = supabase
      .from('orders')
      .select('id, customer_id, full_name, phone, email, city, address, delivery_method, payment_method, comment, promo_code, privacy_policy_version, privacy_accepted_at, subtotal, discount_amount, delivery_amount, total_amount, status, created_at', {count: 'exact'})
      .order('created_at', { ascending: false })
      .order('id', { ascending: false }).limit(250);
    if (cursor) {
      const date = cursor.created_at;
      query.or(`created_at.lt.${date},and(created_at.eq.${date},id.lt.${cursor.id})`);
    }
    const {data, error, count} = await query;

    if (error) {
      throw new Error(
        describeAdminError(error, 'Не удалось загрузить заказы.', {
          permissionMessage:
            'Недостаточно прав для просмотра заказов. Проверьте admin_users и RLS-политики таблиц orders и order_items.',
          missingTableMessage: 'Таблица заказов не найдена в базе. Проверьте миграции проекта.',
        }),
      );
    }
    const page = (data ?? []).map(row => normalizeOrder(row));
    if (!page.length) return orders;
    if (cursor && page.at(-1)?.id === cursor.id) throw new Error('Не удалось получить следующую страницу заказов.');
    orders.push(...page);
    if (count != null ? page.length >= count : page.length < 250) return orders;
    cursor = page.at(-1);
  }
}

export async function fetchAdminOrderItems(orderId: string): Promise<AdminOrderItem[]> {
  const { data, error } = await supabase
    .from('order_items')
    .select('id, order_id, product_id, product_name, color_name, color_hex, size, quantity, unit_price, total_price')
    .eq('order_id', orderId)
    .order('id', { ascending: true });

  if (error) {
    throw new Error(
      describeAdminError(error, 'Не удалось загрузить товары заказа.', {
        permissionMessage:
          'Недостаточно прав для просмотра состава заказа. Проверьте RLS-политики order_items.',
      }),
    );
  }
  return (data ?? []) as AdminOrderItem[];
}

/**
 * Updates an order's status. `.select().maybeSingle()` after the update is
 * intentional: a plain `.update().eq()` reports no error at all when RLS
 * (or a since-deleted order) blocks the write — Postgres just matches zero
 * rows and Supabase treats that as success. Reading the row back is the
 * only way to confirm the update actually happened.
 */
export async function updateAdminOrderStatus(orderId: string, status: OrderStatus, expectedStatus: OrderStatus) {
  const { data, error } = await supabase
    .from('orders')
    .update({ status })
    .eq('id', orderId)
    .eq('status', expectedStatus)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(
      describeAdminError(error, 'Не удалось изменить статус заказа.', {
        permissionMessage:
          'Недостаточно прав для изменения статуса заказа. Проверьте admin_users и RLS-политику orders.',
        missingColumnMessage: 'Схема заказов устарела. Проверьте применённые SQL-миграции.',
      }),
    );
  }

  if (!data) {
    throw new Error(
      'Статус не обновлён: заказ уже изменился или его удалили. Обновите список и проверьте статус заново.',
    );
  }
}
