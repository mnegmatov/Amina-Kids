import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';

export const AdminLoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError('');
    setSubmitting(true);

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    setSubmitting(false);

    if (signInError) {
      setError('Неверный email или пароль.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F1E5] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm bg-white rounded-[26px] border border-[#E6DDD0] shadow-[0_14px_40px_rgba(74,58,11,0.06)] p-7 sm:p-8">
        <div className="flex flex-col items-center text-center mb-7">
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-semibold text-[#7A695D] uppercase tracking-wider mb-1.5">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@aminakids.tj"
              className="w-full px-4 py-2.5 min-h-[44px] rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/40 text-sm text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B] focus:bg-white transition-colors"
              autoComplete="username"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#7A695D] uppercase tracking-wider mb-1.5">
              Пароль
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-2.5 min-h-[44px] rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/40 text-sm text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B] focus:bg-white transition-colors"
              autoComplete="current-password"
            />
          </div>

          {error && (
            <p className="text-[11px] font-medium text-red-600 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5">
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
