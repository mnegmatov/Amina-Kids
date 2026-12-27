import { it } from 'node:test';
import assert from 'node:assert/strict';
import type { AdminOrder } from '../admin/orders/adminOrders';
import { customersBySpend, orderDay, ordersCsv } from '../admin/orders/orderInsights.ts';

it('groups only linked customers, counts delivered totals and omits contacts from CSV', () => {
  const orders = ['pending','cancelled','delivered'].map(status => ({
    id:'=formula', customer_id:'family', full_name:'Private', phone:'private', status,
    created_at:'2026-04-30T21:00:00Z', total_amount:35,
  } as AdminOrder));
  orders.push({...orders[2],customer_id:null});
  const groups = customersBySpend(orders);
  assert.equal(groups.length,1);
  assert.equal(groups[0].spent,35);
  assert.equal(groups[0].cancelled,1);
  assert.equal(orderDay(orders[0].created_at),'2026-05-01');
  const csv = ordersCsv(orders,{pending:'Новый',cancelled:'Отменён',delivered:'Доставлен'});
  assert.doesNotMatch(csv,/private/i);
  assert.match(csv, /'=formula/);
});
