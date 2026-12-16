import { useState, type FormEvent } from 'react';
import { passwordRecoveryClient } from '../../lib/supabase';
import { AdminTotp } from '../AdminTotp';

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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !token) return;
    if (new TextEncoder().encode(password).length > 72) { setError('Пароль должен занимать не более 72 байт.'); return; }
    if (password !== confirm) { setError('Пароли должны совпадать.'); return; }
    setBusy(true);
    setError('');
    try {
      if (!verified) {
        const { data, error } = await client.auth.verifyOtp({ type: 'recovery', token_hash: token });
        if (error || !data.session) throw new Error('Ссылка использована или истекла. Попросите владельца создать новую.');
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
      if (error) throw new Error('Не удалось сохранить пароль. Укажите новый пароль длиной от 12 символов.');
      await client.auth.signOut({ scope: 'global' });
      setPassword('');
      setConfirm('');
      setDone(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить пароль.');
    } finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-md space-y-4 rounded-3xl bg-white p-6 text-[#4A3A0B]">
    <h1 className="font-serif text-2xl">Пароль сотрудника</h1>
    {done ? <p>Пароль сохранён. <a className="underline" href="/admin/login">Войти в админку</a></p>
      : factor ? <AdminTotp factorId={factor} auth={client.auth} onVerified={() => setFactor(undefined)} />
        : token ? <form className="space-y-3" onSubmit={(event) => void submit(event)}>
          <label className="block">Новый пароль<input className="block w-full rounded-xl border p-2" autoComplete="new-password" type="password" minLength={12} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <label className="block">Повторите пароль<input className="block w-full rounded-xl border p-2" autoComplete="new-password" type="password" minLength={12} required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
          <button type="submit" className="rounded-full bg-[#4A3A0B] px-4 py-2 text-white disabled:opacity-50" disabled={busy}>Сохранить пароль</button>
        </form> : <p>Откройте одноразовую ссылку от владельца магазина.</p>}
    {error && <p role="alert">{error}</p>}
  </main>;
}
