import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type { StaffSession } from './staff/staffContext';
import { supabase } from '../lib/supabase';

export type AdminAuthStatus =
  | 'loading'
  | 'signed-out'
  | 'forbidden'
  | 'mfa-enrollment'
  | 'mfa-required'
  | 'admin';

interface AdminAuthState {
  status: AdminAuthStatus;
  user: User | null;
  factorId?: string;
  staff?: StaffSession;
}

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

      const { data } = await supabase.rpc('get_staff_session');
      const staff = data as StaffSession | null;
      if (!isMounted || check !== generation) return;
      if (!staff?.role) {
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
      if (!staff.allowed) {
        setState({ status: factor ? 'forbidden' : 'mfa-enrollment', user: sessionUser });
        return;
      }
      setState({ status: 'admin', user: sessionUser, staff });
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
