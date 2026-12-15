import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type AdminAuthStatus =
  | 'loading'
  | 'signed-out'
  | 'forbidden'
  | 'mfa-required'
  | 'admin';

interface AdminAuthState {
  status: AdminAuthStatus;
  user: User | null;
  factorId?: string;
}

/**
 * Tracks the current Supabase Auth session and checks whether that user
 * is present in `public.admin_users`. Access to /admin is only granted
 * when status === 'admin'.
 *
 * Relies entirely on the existing "Admins can view own admin record" RLS
 * policy — a non-admin authenticated user simply gets an empty result
 * back (not an error), which this hook treats as 'forbidden'.
 */
export function useAdminAuth(): AdminAuthState {
  const [state, setState] = useState<AdminAuthState>({ status: 'loading', user: null });

  useEffect(() => {
    let isMounted = true;
    let generation = 0;

    async function checkAdminMembership(sessionUser: User | null) {
      const check = ++generation;
      if (!sessionUser) {
        if (isMounted) setState({ status: 'signed-out', user: null });
        return;
      }

      const { data, error } = await supabase
        .from('admin_users')
        .select('user_id')
        .eq('user_id', sessionUser.id)
        .maybeSingle();

      if (!isMounted || check !== generation) return;

      if (error) {
        console.error('[Admin] Failed to check admin_users:', error);
        setState({ status: 'forbidden', user: sessionUser });
        return;
      }

      if (!data) {
        setState({ status: 'forbidden', user: sessionUser });
        return;
      }

      const factor = sessionUser.factors?.find(({ status, factor_type }) =>
        status === 'verified' && factor_type === 'totp',
      );
      if (factor) {
        const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (!isMounted || check !== generation) return;
        if (assurance?.currentLevel !== 'aal2') {
          setState({ status: 'mfa-required', user: sessionUser, factorId: factor.id });
          return;
        }
      }
      setState({ status: 'admin', user: sessionUser });
    }

    supabase.auth.getSession().then(({ data }) => {
      checkAdminMembership(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      setState((prev) => ({ status: 'loading', user: prev.user }));
      setTimeout(() => {
        if (isMounted) void checkAdminMembership(session?.user ?? null);
      }, 0);
    });

    return () => {
      isMounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return state;
}
