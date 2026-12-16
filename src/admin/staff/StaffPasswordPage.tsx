import { useEffect, useRef, useState, type FormEvent } from 'react';
import { passwordRecoveryClient } from '../../lib/supabase';
import { AdminTotp } from '../AdminTotp';

import { passwordError } from './passwordErrors';

// Keep only a non-redeemable receipt for the last completed link in this browser.
const receiptKey = 'amina-staff-password-completed';
async function fingerprint(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

export function StaffPasswordPage() {
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token_hash'));
  const [client] = useState(passwordRecoveryClient);
  const [verified, setVerified] = useState(false);
  const [factor, setFactor] = useState<string>();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const lock = useRef(false);
  const [checking, setChecking] = useState(Boolean(token));
  useEffect(() => {
    if (!token) return;
    let active = true;
    void fingerprint(token).then((id) => {
      if (active && localStorage.getItem(receiptKey) === id) {
        history.replaceState(null, '', '/admin/password');
        setDone(true);
      }
    }).catch(() => undefined).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || checking || done || factor || !token) return;
    if (new TextEncoder().encode(password).length > 72) { setError('Пароль должен занимать не более 72 байт.'); return; }
    if (password !== confirm) { setError('Пароли должны совпадать.'); return; }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (!verified) {
        const { data, error } = await client.auth.verifyOtp({ type: 'recovery', token_hash: token });
        if (error) throw error;
        if (!data.session) { setError('Не удалось начать сеанс. Запросите новую ссылку у владельца.'); return; }
        history.replaceState(null, '', '/admin/password');
        setVerified(true);
        const totp = data.user?.factors?.find(({ status, factor_type }) => status === 'verified' && factor_type === 'totp');
        if (totp) {
          setFactor(totp.id);
          setPassword('');
          setConfirm('');
          return;
        }
      }
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      try { localStorage.setItem(receiptKey, await fingerprint(token)); } catch { /* Private browsing */ }
      await client.auth.signOut({ scope: 'global' }).catch(() => undefined);
      setPassword('');
      setConfirm('');
      setDone(true);
    } catch (reason) {
      setError(passwordError(reason instanceof Error ? reason : {}));
    } finally { lock.current = false; setBusy(false); }
  }

  return <main className="mx-auto my-8 w-[92%] max-w-md space-y-5 rounded-3xl border border-[#E6DDD0] bg-white p-6 text-sm leading-relaxed text-[#4A3A0B] sm:my-16 sm:p-8">
    <h1 className="font-serif text-2xl">Пароль сотрудника</h1>
    {checking ? <p>Проверяем ссылку…</p> : done ? <p>Пароль сохранён. Повторно открывать ссылку не нужно. <a className="underline" href="/admin/login">Войти в админку</a></p>
      : factor ? <AdminTotp factorId={factor} auth={client.auth} onVerified={() => setFactor(undefined)} />
        : token ? <form className="space-y-3" onSubmit={(event) => void submit(event)}>
          <p>Минимум 12 символов. После сохранения войдите с новым паролем. Не обновляйте страницу до завершения.</p>
          <label className="block">Новый пароль<input className="mt-1 block min-h-11 w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] px-3" autoComplete="new-password" type="password" minLength={12} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <label className="block">Повторите пароль<input className="mt-1 block min-h-11 w-full rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] px-3" autoComplete="new-password" type="password" minLength={12} required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
          <button type="submit" className="min-h-11 w-full rounded-full bg-[#4A3A0B] px-4 py-2 text-white disabled:opacity-50" disabled={busy}>Сохранить пароль</button>
        </form> : <p>Откройте последнюю ссылку целиком, включая часть после #. Если ссылка обрезана, скопируйте её из сообщения в браузер.</p>}
    {error && <p className="rounded-xl bg-[#FCE9E7] p-3 text-[#963E37]" role="alert">{error}</p>}
    {!done && !factor && !checking && <a className="block underline" href="/admin/login">Уже установили пароль? Войти в админку</a>}
  </main>;
}
