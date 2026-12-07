import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from './supabase';
import { onDashboardHost } from './hosts';

// On the dashboard host, remember where the user was headed so sign-in on the
// auth host can bring them back to it.
function loginPath() {
  if (!onDashboardHost()) return '/login';
  const here = window.location.pathname + window.location.search;
  return here === '/' || here.startsWith('/welcome') ? '/login' : `/login?redirect=${encodeURIComponent(here)}`;
}

export default function useRequireAuth() {
  const [session, setSession] = useState(undefined); // undefined = loading
  const navigate = useNavigate();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) navigate(loginPath());
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (!newSession) navigate(loginPath());
    });

    return () => listener.subscription.unsubscribe();
  }, [navigate]);

  return session;
}
