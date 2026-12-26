import React from 'react';
import { Truck, CreditCard, MapPin } from 'lucide-react';
import { shopAddress } from '../data/storeContacts';
import { formatPrice } from '../utils/format';
import { DEFAULT_DELIVERY_CONFIG, minDeliveryFee, type DeliveryConfig } from '../lib/deliveryMath';

interface ShippingPageProps {
  deliveryConfig?: DeliveryConfig;
}

export const ShippingPage: React.FC<ShippingPageProps> = ({
  deliveryConfig = DEFAULT_DELIVERY_CONFIG,
}) => {
  const { settings, zones } = deliveryConfig;
  const activeZones = zones.filter((zone) => zone.isActive);
  const minFee = minDeliveryFee(deliveryConfig, 'pickup');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
      <div className="text-center space-y-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--rose-accent)]">Покупателям</span>
        <h1 className="text-3xl sm:text-4xl font-serif font-normal text-[#4A3A0B] tracking-tight">
          Доставка и оплата
        </h1>
        <p className="text-sm text-[var(--text-muted)]">Вся информация об условиях отправки, тарифах по городам и способах оплаты</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-7 bg-white rounded-[26px] border border-[#EBE3D6] shadow-[0_6px_28px_rgba(74,58,11,0.03)] space-y-4">
          <div className="w-11 h-11 rounded-full bg-[#F8EBE8] text-[var(--rose-accent)] flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
          <h3 className="font-serif text-xl font-normal text-[#4A3A0B]">Способы доставки</h3>
          <ul className="text-xs sm:text-sm text-[var(--text-muted)] space-y-3 leading-relaxed">
            <li className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] p-3.5">
              <strong className="text-[#4A3A0B] block mb-0.5">Доставка по всему Таджикистану</strong>
              Курьером до двери или в пункт выдачи — от {formatPrice(minFee)} сомони.
              {settings.freeShippingEnabled && settings.freeShippingThreshold > 0
                ? ` Бесплатно при сумме заказа от ${formatPrice(settings.freeShippingThreshold)} сомони после скидок.`
                : ''}
            </li>
            {settings.showroomEnabled && (
              <li className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] p-3.5">
                <strong className="text-[#4A3A0B] block mb-0.5">Самовывоз из магазина ({settings.showroomCity})</strong>
                Бесплатно, {shopAddress}. Номер дома и время уточнит менеджер.
              </li>
            )}
          </ul>
        </div>

        <div className="p-7 bg-white rounded-[26px] border border-[#EBE3D6] shadow-[0_6px_28px_rgba(74,58,11,0.03)] space-y-4">
          <div className="w-11 h-11 rounded-full bg-[#F8EBE8] text-[var(--rose-accent)] flex items-center justify-center">
            <CreditCard className="w-5 h-5" />
          </div>
          <h3 className="font-serif text-xl font-normal text-[#4A3A0B]">Способы оплаты</h3>
          <ul className="text-xs sm:text-sm text-[var(--text-muted)] space-y-3 leading-relaxed">
            <li className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] p-3.5">
              <strong className="text-[#4A3A0B] block mb-0.5">Оплата при получении</strong>
              Наличными или картой (Корти Милли, Visa, Mastercard) курьеру или в шоуруме.
            </li>
            <li className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] p-3.5">
              <strong className="text-[#4A3A0B] block mb-0.5">Перевод / QR-оплата</strong>
              Корти Милли, Алиф, Душанбе Сити по согласованию с менеджером при подтверждении заказа.
            </li>
            <li className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] p-3.5">
              <strong className="text-[#4A3A0B] block mb-0.5">Без предоплаты</strong>
              Оплата только после проверки заказа при получении.
            </li>
          </ul>
        </div>
      </div>

      {/* City Tariffs Section */}
      {activeZones.length > 0 && (
        <section className="p-6 sm:p-8 bg-white rounded-[26px] border border-[#EBE3D6] shadow-[0_6px_28px_rgba(74,58,11,0.03)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#F8EBE8] text-[var(--rose-accent)] flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-serif text-xl font-normal text-[#4A3A0B]">Тарифы и сроки по городам</h2>
                <p className="text-xs text-[var(--text-muted)]">Точная стоимость рассчитывается автоматически при оформлении заказа</p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#EFE7D8] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2.5 pr-4 font-semibold">Город / регион</th>
                  <th className="py-2.5 px-3 font-semibold">Курьер</th>
                  <th className="py-2.5 px-3 font-semibold">Пункт выдачи</th>
                  <th className="py-2.5 pl-3 font-semibold">Срок</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2E9DB]">
                {activeZones.map((zone) => (
                  <tr key={zone.id}>
                    <td className="py-3 pr-4 font-semibold text-[#4A3A0B]">
                      {zone.name}
                      {settings.freeShippingEnabled && zone.freeShippingThreshold !== null && (
                        <span className="block text-[11px] font-normal text-emerald-700 mt-0.5">
                          Бесплатно от {formatPrice(zone.freeShippingThreshold)} сомони
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-[#4A3A0B] tabular-nums whitespace-nowrap">
                      {formatPrice(zone.courierFee)} с.
                    </td>
                    <td className="py-3 px-3 text-[#4A3A0B] tabular-nums whitespace-nowrap">
                      {formatPrice(zone.pickupFee)} с.
                    </td>
                    <td className="py-3 pl-3 text-[var(--text-muted)] whitespace-nowrap">
                      {zone.estimatedDays}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#FAF6F0]/60">
                  <td className="py-3 pr-4 text-[#4A3A0B] font-medium">Другие города Таджикистана</td>
                  <td className="py-3 px-3 text-[#4A3A0B] tabular-nums whitespace-nowrap">{formatPrice(settings.defaultCourierFee)} с.</td>
                  <td className="py-3 px-3 text-[#4A3A0B] tabular-nums whitespace-nowrap">{formatPrice(settings.defaultPickupFee)} с.</td>
                  <td className="py-3 pl-3 text-[var(--text-muted)] whitespace-nowrap">1–3 дня</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
