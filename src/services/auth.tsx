import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { supabase } from './supabase';

/** Site publicado, usado como destino do link de confirmação quando o cadastro é feito no celular. */
const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL || 'https://fitchefai-mu.vercel.app';

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
};

const AuthContext = createContext<AuthContextValue>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={{ session, loading }}>{children}</AuthContext.Provider>;
}

export function useSession(): AuthContextValue {
  return useContext(AuthContext);
}

/** Resultado de login/cadastro: erro, aviso de sucesso, ou nada (sessão aberta). */
export type AuthResult = { error: string } | { notice: string } | null;

const ERROR_MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/email not confirmed/i, 'Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada e o spam.'],
  [/user already registered/i, 'Este e-mail já está cadastrado. Faça login.'],
  [/password should be at least (\d+)/i, 'A senha precisa ter pelo menos $1 caracteres.'],
  [/unable to validate email|invalid email|email address .* is invalid/i, 'E-mail inválido.'],
  [/rate limit|too many requests|security purposes/i, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'],
];

/** True se `iso` é uma data válida anterior a agora menos `ms`. */
export function isOlderThan(iso: string | undefined, ms: number, now: number = Date.now()): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && now - t > ms;
}

export function translateAuthError(message: string): string {
  for (const [pattern, text] of ERROR_MESSAGES) {
    const m = pattern.exec(message);
    if (m) return text.replace('$1', m[1] ?? '');
  }
  return message;
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return error ? { error: translateAuthError(error.message) } : null;
}

export async function signUp(email: string, password: string): Promise<AuthResult> {
  const address = email.trim();
  // No navegador, o link de confirmação volta para o próprio site (Vercel ou localhost).
  // No celular não existe window.location: o link abre o site publicado.
  const emailRedirectTo = Platform.OS === 'web' && typeof window !== 'undefined' && window.location ? window.location.origin : SITE_URL;
  const { data, error } = await supabase.auth.signUp({
    email: address,
    password,
    options: { emailRedirectTo },
  });
  if (error) return { error: translateAuthError(error.message) };
  // Com confirmação de e-mail ativa, o Supabase devolve um usuário sem identidades
  // quando o e-mail já existe, e não envia novo e-mail.
  if (data.user && data.user.identities?.length === 0) {
    return { error: 'Este e-mail já está cadastrado. Faça login.' };
  }
  // E-mail já cadastrado mas ainda não confirmado: o Supabase devolve o usuário antigo
  // (com a data de criação original) e reenvia o link, em vez de retornar erro.
  if (data.user && !data.session && isOlderThan(data.user.created_at, 60_000)) {
    return {
      error: `Este e-mail já está cadastrado, mas ainda não foi confirmado. Reenviamos o link de confirmação para ${address} (confira também o spam).`,
    };
  }
  if (!data.session) {
    return {
      notice: `Cadastro realizado! Enviamos um link de confirmação para ${address}. Abra o e-mail (confira também o spam) e depois faça login.`,
    };
  }
  return null;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}
