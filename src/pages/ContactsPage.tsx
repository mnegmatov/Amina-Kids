import { MessageCircle, Instagram, MapPin, Clock } from 'lucide-react';
import { shopAddress, shopHours, shopInstagram, shopMapUrl, shopTelegram, shopWhatsAppNumber, shopWhatsAppUrl } from '../data/storeContacts';

export function ContactsPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="text-center space-y-2">
        <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#4A3A0B]">Контакты и Шоурум</h1>
        <p className="text-xs text-[#7A695D]">Основной магазин AMINA KIDS находится в Худжанде. Доставляем по всему Таджикистану.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        {/* Contact Info Card */}
        <div className="p-8 bg-white rounded-3xl border border-[#E8E0D5] shadow-sm space-y-6">
          <h3 className="text-base font-bold text-[#33261D] border-b border-[#E8E0D5] pb-3">Наши данные</h3>

          <div className="space-y-4 text-xs text-[#33261D]">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#E2A69B] shrink-0 mt-0.5" />
              <div>
                <strong className="block text-[#4A3A0B]">Адрес шоурума:</strong>
                <a href={shopMapUrl} target="_blank" rel="noreferrer" className="text-[#4A3A0B] underline">{shopAddress}</a>
                <p className="mt-1 text-[#7A695D]">Номер дома и время самовывоза уточнит менеджер.</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MessageCircle className="w-5 h-5 text-[#E2A69B] shrink-0 mt-0.5" />
              <div>
                <strong className="block text-[#4A3A0B]">WhatsApp:</strong>
                <a href={shopWhatsAppUrl} target="_blank" rel="noreferrer" className="text-[#E2A69B] font-bold hover:underline">
                  +{shopWhatsAppNumber}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Instagram className="w-5 h-5 text-[#E2A69B] shrink-0 mt-0.5" />
              <div>
                <strong className="block text-[#4A3A0B]">Instagram:</strong>
                <a href={shopInstagram.url} target="_blank" rel="noreferrer" className="text-[#E2A69B] font-bold hover:underline">{shopInstagram.label}</a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-[#E2A69B] shrink-0 mt-0.5" />
              <div>
                <strong className="block text-[#4A3A0B]">Режим работы:</strong>
                <p className="text-[#7A695D]">{shopHours} без перерывов</p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-8 bg-[#FAF6F0] rounded-3xl border border-[#E8E0D5] space-y-4">
          <h3 className="text-base font-bold text-[#33261D]">Задать вопрос или записаться в шоурум</h3>
          <a
            href={shopWhatsAppUrl}
            target="_blank"
            rel="noreferrer"
            className="w-full py-3 min-h-[46px] bg-[#E2A69B] text-white font-bold rounded-xl hover:bg-[#C88B80] transition-colors flex items-center justify-center"
          >
            Написать в WhatsApp
          </a>
          <a
            href={shopTelegram.url}
            target="_blank"
            rel="noreferrer"
            className="w-full py-3 min-h-[46px] rounded-xl border border-[#E8E0D5] bg-white text-[#4A3A0B] font-semibold hover:border-[#E2A69B] flex items-center justify-center"
          >
            Telegram {shopTelegram.label}
          </a>
        </div>
      </div>
    </div>
  );
}
