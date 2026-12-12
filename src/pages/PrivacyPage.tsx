import { useEffect, useState } from 'react';
import { fetchPrivacyPolicy, type PrivacyPolicy } from '../lib/privacyPolicy';
import { shopAddress, shopWhatsAppUrl } from '../data/storeContacts';

function StorefrontPrivacyNotice() {
  return (
    <>
      <p>За обработку данных в AMINA KIDS отвечает Мирзоева Муштари Мамадалимовна. Адрес магазина: {shopAddress}.</p>
      <h2 className="font-semibold text-[#4A3A0B]">Просмотр каталога</h2>
      <p>Корзина и избранное сохраняются в браузере. Сайт размещён на Netlify, данные каталога и отзывы хранятся в Supabase, регион Ирландия. Эти сервисы могут обрабатывать технические данные запросов, необходимые для работы сайта.</p>
      <h2 className="font-semibold text-[#4A3A0B]">Отзывы и обращения</h2>
      <p>Для отправки отзыва сайт запрашивает имя, оценку и комментарий. Отзыв публикуется после модерации. Не указывайте в отзыве телефон, адрес или данные заказа. Если вы переходите в WhatsApp, Instagram или Telegram, переписка ведётся в соответствующем сервисе.</p>
      <p>Чтобы узнать, какие данные о вас обрабатываются, запросить их исправление или удаление, <a href={shopWhatsAppUrl} target="_blank" rel="noreferrer" className="underline">напишите магазину в WhatsApp</a>.</p>
      <h2 className="font-semibold text-[#4A3A0B]">Заказы через сайт</h2>
      <p>Оформление заказов на сайте пока недоступно. Условия обработки данных заказа появятся здесь до открытия оформления.</p>
    </>
  );
}

export function PrivacyPage({ current }: { current: PrivacyPolicy | null | undefined }) {
  const requested = new URLSearchParams(window.location.search).get('version');
  const historicalVersion = requested && requested !== current?.version ? requested : null;
  const [historical, setHistorical] = useState<{ version: string; policy: PrivacyPolicy | null }>();
  useEffect(() => {
    if (!historicalVersion) return;
    let cancelled = false;
    fetchPrivacyPolicy(historicalVersion).catch(() => null).then((policy) => {
      if (!cancelled) setHistorical({ version: historicalVersion, policy });
    });
    return () => { cancelled = true; };
  }, [historicalVersion]);

  let policy = current;
  if (historicalVersion) {
    policy = historical?.version === historicalVersion ? historical.policy : undefined;
  }
  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
      <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#4A3A0B]">
        Политика конфиденциальности
      </h1>
      <div className="p-6 bg-white rounded-3xl border border-[#E8E0D5] shadow-sm space-y-4 text-sm leading-relaxed text-[#33261D] break-words">
        {policy && <p className="text-xs text-[#7A695D]">Версия {policy.version}</p>}
        {!policy && !historicalVersion && <StorefrontPrivacyNotice />}
        {historicalVersion && policy === undefined && <p role="status">Загружаем политику конфиденциальности…</p>}
        {historicalVersion && policy === null && <p>Эта версия политики конфиденциальности недоступна.</p>}
        {policy?.body.split(/\r?\n\s*\r?\n/).map((paragraph, index) => (
          <p key={index} className="whitespace-pre-line">{paragraph}</p>
        ))}
      </div>
    </article>
  );
}
