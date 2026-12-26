import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

interface Props {
  factorId?: string;
  auth?: typeof supabase.auth;
  onVerified?: () => void;
}

const button = 'rounded-full border border-[#E6DDD0] px-4 py-2 text-sm font-semibold text-[#4A3A0B] disabled:opacity-50';

export function AdminTotp({ factorId, auth = supabase.auth, onVerified }: Props) {
  const [setup, setSetup] = useState<{ id: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [enrolled, setEnrolled] = useState(false);

  async function enroll() {
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await auth.mfa.enroll({ factorType: 'totp' });
      if (error) throw error;
      setSetup({ id: data.id, secret: data.totp.secret });
    } catch {
      setMessage('Не удалось начать настройку. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = factorId ?? setup?.id;
    if (!id || busy || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setMessage('');
    try {
      const { error } = await auth.mfa.challengeAndVerify({ factorId: id, code });
      if (error) throw error;
      setSetup(null);
      setCode('');
      onVerified?.();
      if (!factorId) {
        setEnrolled(true);
        setMessage('Приложение подключено. Держите резервный доступ к нему.');
      }
    } catch {
      setMessage('Код не принят. Проверьте код и время на устройстве.');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!setup || busy) return;
    setBusy(true);
    try {
      const { error } = await auth.mfa.unenroll({ factorId: setup.id });
      if (error) throw error;
      setSetup(null);
      setCode('');
      setMessage('');
    } catch {
      setMessage('Не удалось отменить настройку. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-[22px] border border-[#E6DDD0] bg-white p-5 text-[#4A3A0B]">
      <h2 className="font-serif text-xl">Двухэтапный вход</h2>
      {!factorId && !setup && !enrolled && (
        <button type="button" className={button} disabled={busy} onClick={() => void enroll()}>Подключить приложение</button>
      )}
      {setup && (
        <p className="text-sm">Добавьте ключ в приложение-аутентификатор и введите его код. <code className="block break-all">{setup.secret}</code></p>
      )}
      {(factorId || setup) && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void verify(event)}>
          <label className="block text-xs">
            Код из приложения
            <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required
              value={code} onChange={(event) => setCode(event.target.value)} className="block w-36 rounded-xl border border-[#E6DDD0] p-2 text-sm" />
          </label>
          <button type="submit" className={button} disabled={busy}>Подтвердить</button>
          {setup && <button type="button" className={button} disabled={busy} onClick={() => void cancel()}>Отменить настройку</button>}
          {factorId && <button type="button" className={button} disabled={busy} onClick={() => void auth.signOut({ scope: 'local' }).then(() => { if (onVerified) location.replace('/admin/login'); })}>Выйти</button>}
        </form>
      )}
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
  );
}
