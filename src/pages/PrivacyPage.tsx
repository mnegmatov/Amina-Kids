import { useEffect, useState } from 'react';
import { fetchPrivacyPolicy, type PrivacyPolicy } from '../lib/privacyPolicy';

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
        {policy === undefined && <p role="status">Загружаем политику конфиденциальности…</p>}
        {policy === null && <p>Политика конфиденциальности недоступна.</p>}
        {policy?.body.split(/\r?\n\s*\r?\n/).map((paragraph, index) => (
          <p key={index} className="whitespace-pre-line">{paragraph}</p>
        ))}
      </div>
    </article>
  );
}
