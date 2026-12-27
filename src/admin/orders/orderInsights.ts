import type { AdminOrder } from './adminOrders';

const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dushanbe' });
export function orderDay(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : day.format(date);
}

export function customersBySpend(orders: AdminOrder[]) {
  const groups = new Map<string, AdminOrder[]>();
  for (const order of orders) {
    if (!order.customer_id) continue;
    const history = groups.get(order.customer_id) ?? [];
    history.push(order);
    groups.set(order.customer_id, history);
  }
  return Array.from(groups, ([id, history]) => {
    const delivered = history.filter(o => o.status === 'delivered');
    const spent = delivered.reduce((sum,o) => sum + o.total_amount, 0);
    return { id, history, latest: history[0], spent, delivered: delivered.length,
      cancelled: history.filter(o => o.status === 'cancelled').length };
  }).sort((a,b) => b.spent - a.spent);
}

function cell(value: string | number) {
  const text = String(value).replace(/[\r\n\t]/g, ' ');
  const safe = typeof value === 'string' && /^\s*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"','""') + '"';
}

export function ordersCsv(orders: AdminOrder[], labels: Record<string,string>) {
  const rows = orders.map(o => [o.id, orderDay(o.created_at), labels[o.status], o.subtotal,
    o.discount_amount, o.delivery_amount, o.total_amount]);
  return '\uFEFF' + [['Номер','Дата оформления','Статус','Товары','Скидка','Доставка','Итого, сомони'], ...rows]
    .map(row => row.map(cell).join(';')).join('\r\n');
}
