import React, { useState } from 'react';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export const AdminLoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!isSupabaseConfigured) {
      setError(
        'Локально не настроены VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY. Добавьте их в .env.local или запустите npm run demo:admin.',
      );
      return;
    }

    setError('');
    setSubmitting(true);

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    setSubmitting(false);

    if (signInError) {
      const msg = signInError.message.toLowerCase();
      if (msg.includes('fetch') || msg.includes('network')) {
        setError('Не удалось подключиться к Supabase. Проверьте VITE_SUPABASE_URL и соединение.');
      } else {
        setError('Неверный email или пароль.');
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F1E5] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm bg-white rounded-[26px] border border-[#E6DDD0] shadow-[0_14px_40px_rgba(74,58,11,0.06)] p-7 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src="/logo-bear.png"
            alt="Amina Kids"
            className="w-12 h-12 object-contain mb-3"
            width={48}
            height={48}
          />
          <h1 className="font-serif text-2xl font-normal text-[#4A3A0B] tracking-tight">
            Amina Kids Admin
          </h1>
          <p className="text-xs text-[#7A695D] mt-1">Вход для команды бутика</p>
        </div>

        {!isSupabaseConfigured && (
          <div className="mb-5 rounded-2xl border border-amber-200 bg-[#FFF8E8] p-3.5 text-xs leading-relaxed text-[#7A5708] space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Supabase не подключён локально</span>
            </div>
            <p>
              Укажите <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> и{' '}
              <code className="font-mono font-semibold">VITE_SUPABASE_PUBLISHABLE_KEY</code> в{' '}
              <code className="font-mono font-semibold">.env.local</code>, либо запустите{' '}
              <code className="font-mono font-semibold">npm run demo:admin</code> для локальной проверки с тестовыми данными.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-[#7A695D] uppercase tracking-wider mb-1.5">
              Email
            </label>
            <input
              id="login-email" type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@aminakids.tj"
              className="w-full px-4 py-2.5 min-h-[44px] rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/40 text-sm text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B] focus:bg-white transition-colors"
              autoComplete="username"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-[#7A695D] uppercase tracking-wider mb-1.5">
              Пароль
            </label>
            <input
              id="login-password" type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-2.5 min-h-[44px] rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/40 text-sm text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B] focus:bg-white transition-colors"
              autoComplete="current-password"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#A14D46] bg-[#FCE9E7] border border-[#E8D1CD] rounded-2xl px-3.5 py-2.5 leading-relaxed">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] py-3 bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold rounded-full hover:bg-[#2C2008] active:scale-[0.98] transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? 'Входим...' : 'Войти'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#EFE7D8] text-center">
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7A695D] hover:text-[#4A3A0B] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Вернуться в магазин</span>
          </a>
        </div>
      </div>
    </div>
  );
};
