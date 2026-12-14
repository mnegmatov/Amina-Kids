import { MessageCircle, Instagram, MapPin, Clock } from 'lucide-react';
import {
  shopAddress,
  shopHours,
  shopInstagram,
  shopMapUrl,
  shopTelegram,
  shopWhatsAppNumber,
  shopWhatsAppUrl,
} from '../data/storeContacts';

export function ContactsPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
      <div className="text-center space-y-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#C88B80]">Шоурум и связь</span>
        <h1 className="text-3xl sm:text-4xl font-serif font-normal text-[#4A3A0B] tracking-tight">
          Контакты и Шоурум
        </h1>
        <p className="text-sm text-[#7A695D]">
          Основной магазин AMINA KIDS находится в Худжанде. Доставляем по всему Таджикистану.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {/* Contact Info Card */}
        <div className="p-7 sm:p-8 bg-white rounded-[26px] border border-[#EBE3D6] shadow-[0_6px_28px_rgba(74,58,11,0.03)] space-y-6">
          <h3 className="font-serif text-xl font-normal text-[#4A3A0B] border-b border-[#EFE7D8] pb-3.5">
            Наши данные
          </h3>

          <div className="space-y-4 text-xs sm:text-sm text-[#4A3A0B]">
            <div className="flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-full bg-[#F8EBE8] text-[#C88B80] inline-flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </span>
              <div>
                <strong className="block text-[#4A3A0B] mb-0.5">Адрес шоурума</strong>
                <a href={shopMapUrl} target="_blank" rel="noreferrer" className="text-[#4A3A0B] underline hover:text-[#C88B80]">
                  {shopAddress}
                </a>
                <p className="mt-1 text-xs text-[#7A695D]">Номер дома и время самовывоза уточнит менеджер.</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-full bg-[#F8EBE8] text-[#C88B80] inline-flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4" />
              </span>
              <div>
                <strong className="block text-[#4A3A0B] mb-0.5">WhatsApp</strong>
                <a
                  href={shopWhatsAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#C88B80] font-semibold hover:underline"
                >
                  +{shopWhatsAppNumber}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-full bg-[#F8EBE8] text-[#C88B80] inline-flex items-center justify-center shrink-0">
                <Instagram className="w-4 h-4" />
              </span>
              <div>
                <strong className="block text-[#4A3A0B] mb-0.5">Instagram</strong>
                <a
                  href={shopInstagram.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#C88B80] font-semibold hover:underline"
                >
                  {shopInstagram.label}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-full bg-[#F8EBE8] text-[#C88B80] inline-flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </span>
              <div>
                <strong className="block text-[#4A3A0B] mb-0.5">Режим работы</strong>
                <p className="text-xs text-[#7A695D]">{shopHours} без перерывов</p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-7 sm:p-8 bg-white rounded-[26px] border border-[#EBE3D6] shadow-[0_6px_28px_rgba(74,58,11,0.03)] space-y-4">
          <h3 className="font-serif text-xl font-normal text-[#4A3A0B]">Задать вопрос или записаться в шоурум</h3>
          <p className="text-xs sm:text-sm text-[#7A695D] leading-relaxed">
            Поможем подобрать нужный возраст и размер, отправим живые фото и согласуем удобное время примерки.
          </p>
          <a
            href={shopWhatsAppUrl}
            target="_blank"
            rel="noreferrer"
            className="w-full py-3.5 min-h-[48px] bg-[#4A3A0B] text-[#F7F1E5] text-xs sm:text-sm font-semibold rounded-full hover:bg-[#2C2008] transition-colors flex items-center justify-center shadow-xs"
          >
            Написать в WhatsApp
          </a>
          <a
            href={shopTelegram.url}
            target="_blank"
            rel="noreferrer"
            className="w-full py-3.5 min-h-[48px] rounded-full border border-[#E6DDD0] bg-[#FAF6F0] text-[#4A3A0B] text-xs sm:text-sm font-semibold hover:border-[#C88B80] transition-colors flex items-center justify-center"
          >
            Telegram {shopTelegram.label}
          </a>
        </div>
      </div>
    </div>
  );
}
