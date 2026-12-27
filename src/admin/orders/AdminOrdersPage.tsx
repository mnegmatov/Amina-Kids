import { TrackingLink } from './TrackingLink';
import { Customers } from './Customers';
import { orderDay, ordersCsv } from './orderInsights';
import { RecordStaffHistory } from '../staff/StaffHistory';
import { useStaff } from '../staff/staffContext';
import { AdminSalesHistory } from './AdminSalesHistory';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ChevronRight,
  Kanban,
  List,
  Loader2,
  MessageCircle,
  Package,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  User as UserIcon,
  X,
} from 'lucide-react';
import { formatPrice } from '../../utils/format';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { AnimatePresence, motion } from 'motion/react';
import { AdminShell } from '../AdminShell';
import { OrderReviewInvite } from './OrderReviewInvite';
import {
  AdminOrder,
  AdminOrderItem,
  DELIVERY_LABELS,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_OPTIONS,
  OrderStatus,
  PAYMENT_LABELS,
  fetchAdminOrderItems,
  fetchAdminOrders,
  updateAdminOrderStatus,
} from './adminOrders';

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: 'bg-[#FFF3D8] text-[#8B6508]',
  confirmed: 'bg-[#EAF3FF] text-[#31689E]',
  packing: 'bg-[#F3ECFF] text-[#7651A8]',
  shipped: 'bg-[#E8F5F0] text-[#317A61]',
  delivered: 'bg-[#E5F6E9] text-[#2F7A43]',
  cancelled: 'bg-[#FCE9E7] text-[#A14D46]',
};

const STEPPER_STAGES: { status: OrderStatus; label: string }[] = [
  { status: 'pending', label: 'Новый' },
  { status: 'confirmed', label: 'Принят' },
  { status: 'packing', label: 'Сборка' },
  { status: 'shipped', label: 'В пути' },
  { status: 'delivered', label: 'Доставлен' },
];

function formatDate(value: string) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function shortId(id: string) {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

function whatsAppHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 ? `https://wa.me/${digits}` : null;
}

interface AdminOrdersPageProps {
  user?: User | null;
}

export const AdminOrdersPage: React.FC<AdminOrdersPageProps> = ({ user }) => {
  const role = useStaff()?.role;
  const seller = role === 'seller';
  const insights = role === 'owner' || role === 'manager';
  const [customers, showCustomers] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [synced, setSynced] = useState('');
  const fetching = useRef(false);
  const edits = useRef(0);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [items, setItems] = useState<AdminOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [error, setError] = useState('');
  const [itemsError, setItemsError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [statusSaving, setStatusSaving] = useState(false);
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [pendingCancel, setPendingCancel] = useState(false);
  const orderRequestRef = useRef(0);
  const statusSavingRef = useRef(false);
  const orderDrawerRef = useRef<HTMLElement | null>(null);
  const cancelDialogRef = useRef<HTMLDivElement>(null);

  const loadOrders = useCallback(async (background = false) => {
    if (fetching.current) return;
    fetching.current = true;
    const revision = edits.current;
    if (!background) setLoading(true);
    setError('');
    try {
      const fresh = await fetchAdminOrders();
      if (!statusSavingRef.current && edits.current === revision) {
        setOrders(fresh);
        setSynced(new Date().toLocaleTimeString('ru-RU'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить заказы');
    } finally {
      fetching.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (selectedOrder) return;
    const sync = () => { if (!document.hidden) void loadOrders(true); };
    document.addEventListener('visibilitychange', sync);
    const timer = window.setInterval(sync, 120000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [selectedOrder, loadOrders]);

  useBodyScrollLock(Boolean(selectedOrder));

  useEffect(() => {
    if (!selectedOrder) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingCancel) {
          if (!statusSaving) setPendingCancel(false);
        } else {
          setSelectedOrder(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedOrder, pendingCancel, statusSaving]);

  const openOrder = async (order: AdminOrder) => {
    const requestId = ++orderRequestRef.current;
    setSelectedOrder(order);
    setItems([]);
    setItemsError('');
    setStatusError('');
    setPendingCancel(false);
    setItemsLoading(true);
    try {
      const nextItems = await fetchAdminOrderItems(order.id);
      if (requestId === orderRequestRef.current) setItems(nextItems);
    } catch (err) {
      if (requestId === orderRequestRef.current) {
        setItemsError(err instanceof Error ? err.message : 'Не удалось загрузить товары заказа');
      }
    } finally {
      if (requestId === orderRequestRef.current) setItemsLoading(false);
    }
  };

  const closeOrder = () => {
    orderRequestRef.current += 1;
    setSelectedOrder(null);
    setPendingCancel(false);
  };

  useFocusTrap(Boolean(selectedOrder) && !pendingCancel, orderDrawerRef, closeOrder);
  useFocusTrap(Boolean(pendingCancel), cancelDialogRef, () => {
    if (!statusSavingRef.current) setPendingCancel(false);
  });

  const pendingCount = useMemo(() => orders.filter((order) => order.status === 'pending').length, [orders]);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders
      .filter((order) => {
        const matchesStatus = filter === 'all' || order.status === filter;
        const matchesSearch =
          !query ||
          [order.id, order.full_name, order.phone, order.email ?? '', order.city]
            .some((value) => value.toLowerCase().includes(query));
        const day = orderDay(order.created_at);
        return matchesStatus && matchesSearch && (!from || day >= from) && (!to || day <= to);
      })
      .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
  }, [filter, orders, search, from, to]);

  const kanbanColumns = useMemo(
    () => [
      {
        id: 'new',
        title: 'Новые',
        dot: '#D99B26',
        items: filteredOrders.filter((o) => o.status === 'pending'),
      },
      {
        id: 'progress',
        title: 'В работе',
        dot: '#31689E',
        items: filteredOrders.filter((o) => o.status === 'confirmed' || o.status === 'packing'),
      },
      {
        id: 'delivery',
        title: 'Доставка и закрытые',
        dot: '#2F7A43',
        items: filteredOrders.filter((o) => o.status === 'shipped' || o.status === 'delivered' || o.status === 'cancelled'),
      },
    ],
    [filteredOrders],
  );

  const performStatusChange = async (status: OrderStatus) => {
    if (!selectedOrder || statusSavingRef.current || status === selectedOrder.status) return;
    statusSavingRef.current = true;
    setStatusError('');
    setStatusSaving(true);
    try {
      await updateAdminOrderStatus(selectedOrder.id, status, selectedOrder.status);
      edits.current++;
      const updated = { ...selectedOrder, status };
      setSelectedOrder((current) => (current?.id === updated.id ? updated : current));
      setOrders((current) => current.map((order) => (order.id === updated.id ? updated : order)));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Не удалось изменить статус заказа');
    } finally {
      statusSavingRef.current = false;
      setStatusSaving(false);
    }
  };

  const changeStatus = (status: OrderStatus) => {
    if (!selectedOrder || statusSavingRef.current || status === selectedOrder.status) return;
    if (status === 'cancelled') {
      setStatusError('');
      setPendingCancel(true);
      return;
    }
    void performStatusChange(status);
  };

  const confirmCancelOrder = async () => {
    if (statusSavingRef.current) return;
    setPendingCancel(false);
    await performStatusChange('cancelled');
  };

  const nextStatus: { status: OrderStatus; label: string } | undefined = (() => {
    switch (selectedOrder?.status) {
      case 'pending':
        return { status: 'confirmed', label: 'Подтвердить заказ' };
      case 'confirmed':
        return { status: 'packing', label: 'Начать сборку' };
      case 'packing':
        return selectedOrder.delivery_method === 'courier'
          ? { status: 'shipped', label: 'Отметить отправленным' }
          : { status: 'delivered', label: 'Отметить полученным' };
      case 'shipped':
        return { status: 'delivered', label: 'Отметить полученным' };
    }
  })();

  const selectedWhatsApp = selectedOrder ? whatsAppHref(selectedOrder.phone) : null;
  const activeStageIndex = selectedOrder
    ? STEPPER_STAGES.findIndex((s) => s.status === selectedOrder.status)
    : -1;

  return (
    <AdminShell
      activePath="/admin/orders"
      title="Заказы"
      subtitle={loading ? 'Загружаем заказы...' : `Всего в списке: ${filteredOrders.length}`}
      user={user}
      pendingOrdersCount={pendingCount}
      headerActions={
        <div className="flex items-center gap-2">
          <div className="hidden md:inline-flex items-center rounded-full bg-[#EFE7D8] border border-[#E6DDD0] p-1">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'kanban' ? 'bg-white text-[#4A3A0B] shadow-xs' : 'text-[#7A695D]'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              <span>Канбан</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-[#4A3A0B] shadow-xs' : 'text-[#7A695D]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Таблица</span>
            </button>
          </div>

          <button
            onClick={() => void loadOrders()}
            disabled={loading}
            className="flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-white border border-[#E6DDD0] rounded-full text-xs font-semibold text-[#4A3A0B] hover:bg-[#FAF6F0] disabled:opacity-50 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Обновить
          </button>
        </div>
      }
    >
      {!seller && <AdminSalesHistory />}
      <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-[#574632]">
        {insights && <button aria-expanded={customers} onClick={() => showCustomers(!customers)}
          className="rounded-full bg-[#4A3A0B] px-4 py-3 text-white">{customers ? 'Скрыть клиентов' : 'Клиенты'}</button>}
        <label>С <input type="date" className="rounded-xl border border-[#E6DDD0] bg-white p-2" value={from} max={to} onChange={e=>setFrom(e.target.value)} /></label>
        <label>По <input type="date" className="rounded-xl border border-[#E6DDD0] bg-white p-2" value={to} min={from} onChange={e=>setTo(e.target.value)} /></label>
        {(from || to) && <button className="underline" onClick={()=>{setFrom(''); setTo('');}}>Сбросить даты</button>}
        {insights && <button disabled={!filteredOrders.length || loading || !!error} className="rounded-full border border-[#D5C6B3] px-4 py-3 disabled:opacity-50" onClick={() => {
          const url = URL.createObjectURL(new Blob([ordersCsv(filteredOrders, ORDER_STATUS_LABELS)], {type:'text/csv;charset=utf-8'}));
          const link = document.createElement('a');
          link.href = url;
          link.download = 'amina-orders.csv';
          link.click();
          setTimeout(()=>URL.revokeObjectURL(url), 10000);
        }}>Скачать CSV · {filteredOrders.length}</button>}
        {synced && <span className="ml-auto">Обновлено в {synced}</span>}
      </div>
      {customers && insights && <Customers orders={orders} open={openOrder} />}
      <div>
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#7A695D] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Поиск по имени, телефону или ID..."
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] rounded-full border border-[#E6DDD0] bg-white text-base sm:text-sm text-[#4A3A0B] outline-none focus:border-[#E2A69B]"
            />
          </div>
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value as 'all' | OrderStatus)}
            className="px-4 py-2.5 min-h-[44px] rounded-full border border-[#E6DDD0] bg-white text-base sm:text-sm font-medium text-[#4A3A0B] outline-none cursor-pointer"
          >
            <option value="all">Все статусы</option>
            {ORDER_STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {ORDER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="mb-5 bg-white border border-[#E8D1CD] rounded-[22px] p-5 text-sm text-[#A14D46]">
            <p className="font-bold mb-2">Не удалось загрузить заказы</p>
            <p className="text-xs mb-3 break-words">{error}</p>
            <button
              onClick={() => void loadOrders()}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#FCE9E7] text-[#A14D46] text-xs font-bold cursor-pointer"
            >
              Повторить
            </button>
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-[#EBE3D6] rounded-[22px] py-20 flex justify-center text-[#E2A69B] shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white border border-[#EBE3D6] rounded-[22px] py-20 text-center px-4 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
            <ShoppingBag className="w-10 h-10 mx-auto mb-3 text-[#C88B80]" />
            <p className="font-serif text-lg text-[#4A3A0B]">Заказов не найдено</p>
            <p className="text-xs text-[#7A695D] mt-1">Попробуйте изменить фильтр или поисковый запрос.</p>
          </div>
        ) : (
          <>
            {/* Mobile Card View (< md) */}
            <div className="md:hidden space-y-3">
              {filteredOrders.map((order) => (
                <div
                  key={order.id}
                  onClick={() => void openOrder(order)}
                  className="bg-white border border-[#EBE3D6] rounded-[22px] p-4 space-y-3 shadow-[0_2px_10px_rgba(74,58,11,0.025)] active:bg-[#FAF6F0]/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#4A3A0B]">{shortId(order.id)}</span>
                    <span
                      className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-bold ${STATUS_STYLES[order.status] ?? STATUS_STYLES.pending}`}
                    >
                      {ORDER_STATUS_LABELS[order.status] ?? order.status}
                    </span>
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-[#4A3A0B]">{order.full_name || 'Без имени'}</p>
                    <p className="text-xs text-[#7A695D] mt-0.5">
                      {order.phone || 'Телефон не указан'}
                      {order.city ? ` · ${order.city}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#F0E9E1] text-xs">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#7A695D] block">Сумма</span>
                      <span className="text-sm font-bold text-[#4A3A0B]">{formatPrice(order.total_amount)} сомони</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] text-[#7A695D] block">{formatDate(order.created_at)}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void openOrder(order);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#C88B80] hover:text-[#4A3A0B] mt-0.5"
                      >
                        Открыть <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Kanban View (>= md) */}
            {viewMode === 'kanban' ? (
              <div className="hidden md:grid md:grid-cols-3 gap-4 items-start">
                {kanbanColumns.map((col) => (
                  <div
                    key={col.id}
                    className="rounded-[22px] bg-[#EFE7D8]/75 border border-[#E6DDD0] p-3.5 space-y-3 min-h-[280px]"
                  >
                    <div className="flex items-center justify-between px-1.5 pt-0.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#4A3A0B]">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.dot }} />
                        <span>{col.title}</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-white text-[11px] font-bold text-[#7A695D]">
                        {col.items.length}
                      </span>
                    </div>

                    {col.items.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-[#D8CBB9] py-8 text-center text-xs text-[#7A695D]">
                        Нет заказов
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {col.items.map((order) => {
                          const isSelected = selectedOrder?.id === order.id;
                          return (
                            <div
                              key={order.id}
                              onClick={() => void openOrder(order)}
                              className={`rounded-[18px] bg-white p-4 space-y-2.5 cursor-pointer transition-all shadow-[0_2px_8px_rgba(74,58,11,0.025)] hover:shadow-md ${
                                isSelected ? 'border-2 border-[#E2A69B]' : 'border border-[#EBE3D6]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#4A3A0B]">{shortId(order.id)}</span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_STYLES[order.status] ?? STATUS_STYLES.pending}`}
                                >
                                  {ORDER_STATUS_LABELS[order.status] ?? order.status}
                                </span>
                              </div>

                              <div>
                                <p className="text-sm font-semibold text-[#4A3A0B]">{order.full_name || 'Без имени'}</p>
                                <p className="text-[11px] text-[#7A695D] mt-0.5">
                                  {order.city || 'Таджикистан'} · {DELIVERY_LABELS[order.delivery_method] ?? order.delivery_method}
                                </p>
                              </div>

                              <div className="flex items-center justify-between pt-2 border-t border-[#F7F1E5] text-xs">
                                <span className="font-bold text-[#4A3A0B] tabular-nums">
                                  {formatPrice(order.total_amount)} с.
                                </span>
                                <span className="text-[11px] font-semibold text-[#C88B80] inline-flex items-center gap-0.5">
                                  <span>Открыть</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              /* Desktop Table View (>= md) */
              <div className="hidden md:block bg-white border border-[#EBE3D6] rounded-[22px] overflow-hidden shadow-[0_2px_10px_rgba(74,58,11,0.025)] overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-[#FAF6F0] border-b border-[#E6DDD0]">
                    <tr className="text-[10px] uppercase tracking-wider text-[#7A695D]">
                      <th className="px-5 py-3.5">Заказ</th>
                      <th className="px-5 py-3.5">Клиент</th>
                      <th className="px-5 py-3.5">Сумма</th>
                      <th className="px-5 py-3.5">Статус</th>
                      <th className="px-5 py-3.5">Дата</th>
                      <th className="px-5 py-3.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3ECE0]">
                    {filteredOrders.map((order) => (
                      <tr key={order.id} className="hover:bg-[#FAF6F0]/60 transition-colors">
                        <td className="px-5 py-4 text-sm font-bold text-[#4A3A0B]">{shortId(order.id)}</td>
                        <td className="px-5 py-4">
                          <p className="text-sm font-semibold text-[#4A3A0B]">{order.full_name || 'Без имени'}</p>
                          <p className="text-xs text-[#7A695D]">{order.phone || 'Телефон не указан'}</p>
                        </td>
                        <td className="px-5 py-4 text-sm font-bold text-[#4A3A0B] tabular-nums">
                          {formatPrice(order.total_amount)} сомони
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-bold ${STATUS_STYLES[order.status] ?? STATUS_STYLES.pending}`}
                          >
                            {ORDER_STATUS_LABELS[order.status] ?? order.status}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-xs text-[#7A695D] whitespace-nowrap">{formatDate(order.created_at)}</td>
                        <td className="px-5 py-4 text-right">
                          <button
                            onClick={() => void openOrder(order)}
                            className="min-h-[38px] px-3.5 rounded-full bg-[#FAF6F0] hover:bg-[#EFE7D8] inline-flex items-center gap-1 text-xs font-semibold text-[#4A3A0B] cursor-pointer transition-colors"
                          >
                            Открыть <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* Order Inspector Slide-over Drawer */}
      <AnimatePresence>
        {selectedOrder && (
          <div className="fixed inset-0 z-50 p-0 sm:p-6 flex justify-end" role="presentation">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="fixed inset-0 bg-[#4A3A0B]/35 backdrop-blur-xs"
              onClick={closeOrder}
            />
            <motion.aside
              ref={orderDrawerRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="order-drawer-title"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'tween', duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
              className="w-full sm:max-w-xl bg-white sm:rounded-[26px] shadow-2xl overflow-y-auto max-h-[100dvh] overscroll-contain flex flex-col z-10 border border-[#EBE3D6]"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs border-b border-[#EFE7D8] px-5 py-4 flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 id="order-drawer-title" className="font-serif text-xl font-normal text-[#4A3A0B]">
                      {shortId(selectedOrder.id)}
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_STYLES[selectedOrder.status] ?? STATUS_STYLES.pending}`}
                    >
                      {ORDER_STATUS_LABELS[selectedOrder.status] ?? selectedOrder.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#7A695D] mt-0.5">{formatDate(selectedOrder.created_at)}</p>
                </div>

                <div className="flex items-center gap-1.5">
                  {selectedWhatsApp && (
                    <a
                      href={selectedWhatsApp}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[38px] px-3 rounded-full bg-[#E8F5F0] border border-[#CBE7DB] text-[#2F7A43] inline-flex items-center gap-1.5 text-xs font-semibold hover:bg-[#DCF0E7] transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">WhatsApp</span>
                    </a>
                  )}
                  <button
                    onClick={() => window.print()}
                    className="min-h-[38px] px-3 rounded-full border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#EFE7D8] text-[#4A3A0B] cursor-pointer inline-flex items-center gap-1.5 text-xs font-semibold transition-all active:scale-95"
                    title="Печать накладной для курьера"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#C88B80]" />
                    <span>Печать</span>
                  </button>
                  <button
                    onClick={closeOrder}
                    className="p-2 rounded-full hover:bg-[#FAF6F0] text-[#7A695D] cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center transition-colors"
                    aria-label="Закрыть детали заказа"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-5 pb-safe pb-8 sm:pb-6 space-y-5 flex-1">
                {/* 5-Step Progress Bar */}
                {selectedOrder.status !== 'cancelled' && (
                  <div className="grid grid-cols-5 gap-1.5 pt-1" aria-label="Этапы выполнения заказа">
                    {STEPPER_STAGES.map((stage, idx) => {
                      const reached = activeStageIndex >= idx;
                      return (
                        <div key={stage.status} className="space-y-1.5 text-center">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              reached ? 'bg-[#4A3A0B]' : 'bg-[#EFE7D8]'
                            }`}
                          />
                          <span
                            className={`block text-[10px] font-semibold ${
                              reached ? 'text-[#4A3A0B]' : 'text-[#7A695D]/70'
                            }`}
                          >
                            {stage.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <section>
                  <div className="flex items-center gap-2 mb-2 text-[#4A3A0B]">
                    <UserIcon className="w-4 h-4 text-[#C88B80]" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#7A695D]">Клиент</h3>
                  </div>
                  <div className="bg-[#FAF6F0] border border-[#EFE7D8] rounded-2xl p-4 text-sm space-y-1">
                    <p className="font-semibold text-[#4A3A0B]">{selectedOrder.full_name}</p>
                    <p className="text-xs text-[#7A695D]">{selectedOrder.phone}</p>
                    {selectedOrder.email && <p className="text-xs text-[#7A695D] break-all">{selectedOrder.email}</p>}
                    <p className="text-xs text-[#7A695D]">
                      {selectedOrder.city}
                      {selectedOrder.address ? `, ${selectedOrder.address}` : ''}
                    </p>
                  </div>
                </section>

                <section>
                  <div className="flex items-center gap-2 mb-2 text-[#4A3A0B]">
                    <Package className="w-4 h-4 text-[#C88B80]" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#7A695D]">Товары</h3>
                  </div>
                  {itemsLoading ? (
                    <div className="py-8 flex justify-center text-[#E2A69B]">
                      <Loader2 className="w-5 h-5 animate-spin" />
                    </div>
                  ) : itemsError ? (
                    <p className="text-xs text-[#A14D46] bg-[#FCE9E7] rounded-2xl p-3.5 break-words">{itemsError}</p>
                  ) : (
                    <div className="space-y-2">
                      {items.length === 0 ? (
                        <p className="text-xs text-[#7A695D]">Товары заказа не найдены.</p>
                      ) : (
                        items.map((item) => (
                          <div
                            key={String(item.id)}
                            className="border border-[#EBE3D6] rounded-2xl p-3 flex items-center gap-3 bg-white"
                          >
                            <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] flex items-center justify-center shrink-0 text-[#C88B80]">
                              <Package className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-[#4A3A0B] truncate">{item.product_name}</p>
                              <p className="text-[11px] text-[#7A695D]">
                                {item.color_name} · {item.size} · {item.quantity} шт.
                              </p>
                            </div>
                            <p className="text-sm font-bold text-[#4A3A0B] whitespace-nowrap tabular-nums">
                              {formatPrice(item.total_price)} с.
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </section>

                <section>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#7A695D] mb-2">Доставка и оплата</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-[#FAF6F0] border border-[#EFE7D8] rounded-2xl p-3.5">
                      <span className="text-[#7A695D] block mb-0.5">Доставка</span>
                      <b className="text-[#4A3A0B]">
                        {DELIVERY_LABELS[selectedOrder.delivery_method] ?? selectedOrder.delivery_method}
                      </b>
                    </div>
                    <div className="bg-[#FAF6F0] border border-[#EFE7D8] rounded-2xl p-3.5">
                      <span className="text-[#7A695D] block mb-0.5">Оплата</span>
                      <b className="text-[#4A3A0B]">
                        {PAYMENT_LABELS[selectedOrder.payment_method] ?? selectedOrder.payment_method}
                      </b>
                    </div>
                  </div>
                  {insights && <TrackingLink key={selectedOrder.id} orderId={selectedOrder.id} />}
                  <RecordStaffHistory entity="orders" id={selectedOrder.id} revision={selectedOrder.status} />
                  {!seller && selectedOrder.status === 'delivered' && (
                    <OrderReviewInvite key={selectedOrder.id} orderId={selectedOrder.id} />
                  )}
                  {selectedOrder.comment && (
                    <div className="mt-2.5 bg-[#FAF6F0] border border-[#EFE7D8] rounded-2xl p-3.5 text-xs text-[#7A695D]">
                      <b className="text-[#4A3A0B]">Комментарий:</b> {selectedOrder.comment}
                    </div>
                  )}
                  {selectedOrder.promo_code && (
                    <div className="mt-2 text-xs text-[#7A695D]">
                      Промокод: <b className="text-[#4A3A0B]">{selectedOrder.promo_code}</b>
                    </div>
                  )}
                  {selectedOrder.privacy_policy_version && selectedOrder.privacy_accepted_at && (
                    <div className="mt-2 text-[11px] text-[#7A695D]">
                      Согласие на обработку данных · версия {selectedOrder.privacy_policy_version} ·{' '}
                      {new Date(selectedOrder.privacy_accepted_at).toLocaleString('ru-RU')}
                    </div>
                  )}
                </section>

                <section className="border-t border-[#EFE7D8] pt-4">
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between text-[#7A695D]">
                      <span>Товары</span>
                      <span>{formatPrice(selectedOrder.subtotal)} сомони</span>
                    </div>
                    <div className="flex justify-between text-[#7A695D]">
                      <span>Скидка</span>
                      <span>−{formatPrice(selectedOrder.discount_amount)} сомони</span>
                    </div>
                    <div className="flex justify-between text-[#7A695D]">
                      <span>Доставка</span>
                      <span>{formatPrice(selectedOrder.delivery_amount)} сомони</span>
                    </div>
                    <div className="flex justify-between text-base font-bold text-[#4A3A0B] pt-2 border-t border-[#EFE7D8]">
                      <span>Итого</span>
                      <span>{formatPrice(selectedOrder.total_amount)} сомони</span>
                    </div>
                  </div>
                </section>

                <section className="pt-2 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#7A695D]">Статус заказа</h3>
                  {nextStatus && (
                    <button
                      type="button"
                      disabled={statusSaving}
                      onClick={() => changeStatus(nextStatus.status)}
                      className="min-h-[46px] w-full rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] px-4 text-xs font-semibold text-[#F7F1E5] disabled:opacity-50 transition-all cursor-pointer shadow-xs"
                    >
                      {nextStatus.label}
                    </button>
                  )}
                  <select
                    value={selectedOrder.status}
                    onChange={(event) => changeStatus(event.target.value as OrderStatus)}
                    disabled={statusSaving}
                    className="w-full px-4 py-3 min-h-[46px] rounded-full border border-[#E6DDD0] bg-[#FAF6F0]/60 text-xs font-semibold text-[#4A3A0B] outline-none focus:border-[#E2A69B] disabled:opacity-50 cursor-pointer"
                  >
                    {ORDER_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {ORDER_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  {statusError && (
                    <p role="alert" className="text-xs font-semibold text-[#A14D46]">
                      {statusError}
                    </p>
                  )}
                  {statusSaving && <p className="text-xs text-[#7A695D]">Сохраняем статус…</p>}
                </section>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {pendingCancel && selectedOrder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 pb-safe" role="presentation">
          <div
            className="absolute inset-0 bg-[#4A3A0B]/35 backdrop-blur-sm"
            onClick={() => (statusSaving ? null : setPendingCancel(false))}
            role="presentation"
          />
          <div
            ref={cancelDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-dialog-title"
            className="relative w-full max-w-sm bg-white rounded-[24px] shadow-2xl p-6 border border-[#EBE3D6]"
          >
            <h3 id="cancel-order-dialog-title" className="font-serif text-lg font-normal text-[#4A3A0B] mb-2">
              Отменить заказ {shortId(selectedOrder.id)}?
            </h3>
            <p className="text-xs text-[#7A695D] leading-relaxed mb-4">
              Отмена вернёт остатки товаров на склад и освободит резерв, если он есть. Отменённый заказ нельзя вернуть в работу —
              при необходимости покупатель оформит новый заказ.
            </p>
            {statusError && (
              <p role="alert" className="mb-4 rounded-2xl bg-[#FCE9E7] px-3.5 py-2.5 text-xs font-semibold text-[#A14D46]">
                {statusError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingCancel(false)}
                disabled={statusSaving}
                className="min-h-[42px] px-4 py-2 border border-[#E6DDD0] text-xs font-semibold text-[#7A695D] rounded-full hover:bg-[#FAF6F0] transition-colors disabled:opacity-50 cursor-pointer"
              >
                Не отменять
              </button>
              <button
                type="button"
                onClick={() => void confirmCancelOrder()}
                disabled={statusSaving}
                className="min-h-[42px] px-5 py-2 bg-[#A14D46] text-white text-xs font-semibold rounded-full hover:bg-[#8B3E38] transition-all disabled:opacity-60 cursor-pointer"
              >
                {statusSaving ? 'Отменяем…' : 'Отменить заказ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
};
