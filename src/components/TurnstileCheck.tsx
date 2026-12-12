import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string;
      remove: (widgetId: string) => void;
      reset: (widgetId: string) => void;
    };
  }
}

let turnstileScript: Promise<void> | undefined;

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!turnstileScript) {
    turnstileScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      const fail = () => {
        script.remove();
        turnstileScript = undefined;
        reject(new Error('Turnstile unavailable'));
      };
      script.onload = () => window.turnstile ? resolve() : fail();
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  return turnstileScript;
}

export function TurnstileCheck({ onToken, resetSignal }: {
  onToken: (token: string) => void;
  resetSignal: number;
}) {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string>();
  const onTokenRef = useRef(onToken);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let active = true;
    loadTurnstile().then(() => {
      if (!active || !containerRef.current || !window.turnstile) return;
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        action: 'create_order',
        appearance: 'interaction-only',
        callback: (token: string) => onTokenRef.current(token),
        'expired-callback': () => onTokenRef.current(''),
        'error-callback': () => {
          onTokenRef.current('');
          setError('Не удалось выполнить проверку безопасности.');
        },
      });
      setError('');
    }).catch(() => {
      if (active) setError('Проверка безопасности недоступна. Заказ временно нельзя отправить.');
    });
    return () => {
      active = false;
      if (widgetIdRef.current) window.turnstile?.remove(widgetIdRef.current);
      widgetIdRef.current = undefined;
      onTokenRef.current('');
    };
  }, [siteKey, attempt]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current) window.turnstile?.reset(widgetIdRef.current);
  }, [resetSignal]);

  if (!siteKey) {
    return <p role="alert" className="text-xs text-red-700">Проверка безопасности не настроена. Заказ временно недоступен.</p>;
  }
  return <div>
    <div ref={containerRef} aria-label="Проверка безопасности" />
    {error && (
      <div className="mt-2 text-xs">
        <p role="alert" className="text-red-700">{error}</p>
        <button type="button" className="mt-1 min-h-11 underline" onClick={() => {
          setError('');
          setAttempt((current) => current + 1);
        }}>Повторить проверку</button>
      </div>
    )}
  </div>;
}
