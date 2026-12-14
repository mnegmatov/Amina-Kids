import React from 'react';
import { Truck, CreditCard } from 'lucide-react';
import { shopAddress } from '../data/storeContacts';

export const ShippingPage: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
      <div className="text-center space-y-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#C88B80]">Покупателям</span>
        <h1 className="text-3xl sm:text-4xl font-serif font-normal text-[#4A3A0B] tracking-tight">
          Доставка и оплата
        </h1>
        <p className="text-sm text-[#7A695D]">Вся информация об условиях отправки и способах оплаты</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-7 bg-white rounded-[26px] border border-[#EBE3D6] shadow-[0_6px_28px_rgba(74,58,11,0.03)] space-y-4">
          <div className="w-11 h-11 rounded-full bg-[#F8EBE8] text-[#C88B80] flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
          <h3 className="font-serif text-xl font-normal text-[#4A3A0B]">Способы доставки</h3>
          <ul className="text-xs sm:text-sm text-[#7A695D] space-y-3 leading-relaxed">
            <li className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] p-3.5">
              <strong className="text-[#4A3A0B] block mb-0.5">Доставка по всему Таджикистану</strong>
              До двери или в пункт выдачи. Бесплатно при сумме заказа от 5 000 сомони после скидок.
            </li>
            <li className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] p-3.5">
              <strong className="text-[#4A3A0B] block mb-0.5">Самовывоз из магазина</strong>
              Бесплатно, {shopAddress}. Номер дома и время уточнит менеджер.
            </li>
          </ul>
        </div>

        <div className="p-7 bg-white rounded-[26px] border border-[#EBE3D6] shadow-[0_6px_28px_rgba(74,58,11,0.03)] space-y-4">
          <div className="w-11 h-11 rounded-full bg-[#F8EBE8] text-[#C88B80] flex items-center justify-center">
            <CreditCard className="w-5 h-5" />
          </div>
          <h3 className="font-serif text-xl font-normal text-[#4A3A0B]">Способы оплаты</h3>
          <ul className="text-xs sm:text-sm text-[#7A695D] space-y-3 leading-relaxed">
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
    </div>
  );
};
