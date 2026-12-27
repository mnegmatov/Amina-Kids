import { supabase } from '../lib/supabase';
import type { OrderStatus } from './orders/adminOrders';

export interface AdminDashboardOrder {
  id: string;
  full_name: string;
  phone: string;
  city: string;
  delivery_method: string;
  status: OrderStatus;
  total_amount: number;
  created_at: string;
}

export interface DailyRevenuePoint {
  dateKey: string;
  label: string;
  amount: number;
}

export interface AdminOrderStats {
  totalOrders: number;
  pendingOrders: number;
  /** `status = 'delivered'`. */
  completedOrders: number;
  cancelledOrders: number;
  /** Sum of `total_amount` for non-cancelled orders. */
  orderedTotal: number;
  deliveredToday?: number;
  buyers?: number;
  repeatBuyers?: number;
  sizes?: {label: string; units: number}[];
  colors?: {label: string; units: number}[];
  revenueToday: number;
  revenueThisMonth: number;
  averageOrderValue: number;
  dailyRevenue: DailyRevenuePoint[];
  recentOrders: AdminDashboardOrder[];
}

interface OrderStatsRow {
  id?: string;
  full_name?: string | null;
  phone?: string | null;
  city?: string | null;
  delivery_method?: string | null;
  status: string;
  total_amount: number;
  created_at: string;
}

const dushanbeDay = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Asia/Dushanbe' });
const shortDay = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export async function fetchAdminOrderStats(): Promise<AdminOrderStats> {
  const { data: summary, error: summaryError } = await supabase.rpc('admin_order_summary');
  if (summary?.dailyRevenue?.length === 14) {
    return {
      ...summary,
      dailyRevenue: summary.dailyRevenue.map((point: DailyRevenuePoint) => ({
        ...point, label: shortDay.format(new Date(point.dateKey)).replace('.', ''),
      })),
    };
  }
  // Existing installations can still serve the dashboard before migration.
  if (summaryError && !['PGRST202','42883'].includes(summaryError.code)) throw summaryError;
  const rows: OrderStatsRow[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('orders')
      .select('id, full_name, phone, city, delivery_method, status, total_amount, created_at')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const batch = (data ?? []) as OrderStatsRow[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }

  const now = new Date();
  const todayKey = dushanbeDay.format(now);
  const monthKey = todayKey.slice(0, 7);
  const todayUtc = new Date(todayKey + 'T00:00:00Z').getTime();

  const bucketMap = new Map<string, DailyRevenuePoint>();
  const dailyRevenue: DailyRevenuePoint[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const day = new Date(todayUtc - offset * 86400000);
    const key = day.toISOString().slice(0, 10);
    const point: DailyRevenuePoint = {
      dateKey: key,
      label: shortDay.format(day).replace('.', ''),
      amount: 0,
    };
    bucketMap.set(key, point);
    dailyRevenue.push(point);
  }

  let pendingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let revenue = 0;
  let revenueToday = 0;
  let revenueThisMonth = 0;
  let orderedTotal = 0;

  const normalizedOrders: AdminDashboardOrder[] = [];

  for (const row of rows) {
    const amount = Number(row.total_amount) || 0;
    const createdAt = new Date(row.created_at);
    const validDate = !Number.isNaN(createdAt.getTime());

    if (row.status === 'pending') pendingOrders += 1;
    if (row.status === 'delivered') completedOrders += 1;
    if (row.status === 'cancelled') cancelledOrders += 1;

    if (row.status !== 'cancelled') orderedTotal += amount;
    if (row.status === 'delivered') {
      revenue += amount;
      if (validDate) {
        const dayKey = dushanbeDay.format(createdAt);
        if (dayKey === todayKey) revenueToday += amount;
        if (dayKey.slice(0, 7) === monthKey) revenueThisMonth += amount;
        const bucket = bucketMap.get(dayKey);
        if (bucket) bucket.amount += amount;
      }
    }

    if (row.id) {
      normalizedOrders.push({
        id: String(row.id),
        full_name: String(row.full_name ?? ''),
        phone: String(row.phone ?? ''),
        city: String(row.city ?? ''),
        delivery_method: String(row.delivery_method ?? ''),
        status: (row.status || 'pending') as OrderStatus,
        total_amount: amount,
        created_at: String(row.created_at ?? ''),
      });
    }
  }

  const recentOrders = [...normalizedOrders]
    .sort((a, b) => {
      const pendingDiff = Number(b.status === 'pending') - Number(a.status === 'pending');
      if (pendingDiff !== 0) return pendingDiff;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    })
    .slice(0, 5);

  return {
    totalOrders: rows.length,
    pendingOrders,
    completedOrders,
    cancelledOrders,
    orderedTotal,
    revenueToday,
    revenueThisMonth,
    averageOrderValue: completedOrders > 0 ? revenue / completedOrders : 0,
    dailyRevenue,
    recentOrders,
  };
}

export interface SalesFilters {
  from: string;
  to: string;
  product: string;
  color: string;
  size: string;
}

export interface SalesHistory {
  orderedTotal: number;
  completedCount: number;
  revenue: number;
  averageOrder: number;
  quantity: number;
  itemsTotal: number;
  popular: { product_id: string; product_name: string; quantity: number }[];
  promos: { promo_code: string; uses: number }[];
  sales: {
    id: string;
    created_at: string;
    total_amount: number;
    promo_code: string | null;
    items: { product_id: string; product_name: string; color_name: string; size: string; quantity: number; unit_price: number }[];
  }[];
}

export async function fetchAdminSalesHistory(filters: SalesFilters, page: number): Promise<SalesHistory> {
  const { data, error } = await supabase.rpc('get_admin_sales_history', {
    p_from: filters.from, p_to: filters.to, p_product: filters.product.trim(),
    p_color: filters.color.trim(), p_size: filters.size.trim(), p_page: page,
  });
  if (error) throw error;
  if (!data) throw new Error('Сервер не вернул данные истории продаж. Повторите запрос.');
  return data as SalesHistory;
}
