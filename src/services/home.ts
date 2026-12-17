import { isNearExpiry, type NutritionProfileInput } from '../domain';
import { firstName, startOfLocalDayIso, sumMacros, type Macros } from '../domain/home';
import { getAvatarUrl, getProfile } from './profile';
import { supabase } from './supabase';

export interface LastRecipe {
  id?: string;
  title: string;
  prep_time_minutes: number | null;
  created_at: string;
  macros: Macros;
}

export interface HomeData {
  name: string | null;
  email: string | null;
  profile: NutritionProfileInput | null;
  /** Macros das receitas marcadas como feitas hoje (dia local). */
  consumedToday: Macros;
  pantryCount: number;
  nearExpiryCount: number;
  recipesCount: number;
  lastRecipe: LastRecipe | null;
  /** Foto de perfil do usuário, ou null (mostra a inicial). */
  avatarUrl: string | null;
}

/**
 * Busca tudo o que a tela inicial mostra. A RLS limita cada consulta ao usuário logado.
 * Usa a sessão em cache (getSession, sem rede) em vez de getUser (que bate no servidor de
 * Auth), e roda as consultas em paralelo, para a tela aparecer rápido depois do login.
 */
export async function getHomeData(now: Date = new Date()): Promise<HomeData> {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user ?? null;

  const [profile, pantry, cooked, recipesCount, last, avatarUrl] = await Promise.all([
    getProfile().catch(() => null),
    supabase.from('pantry_items').select('expires_at').is('archived_at', null).gt('quantity', 0),
    supabase.from('generated_recipes').select('macros').gte('cooked_at', startOfLocalDayIso(now)),
    supabase.from('generated_recipes').select('id', { count: 'exact', head: true }),
    supabase
      .from('generated_recipes')
      .select('id, title, prep_time_minutes, created_at, macros')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    getAvatarUrl().catch(() => null),
  ]);

  const pantryRows = (pantry.data ?? []) as { expires_at: string | null }[];
  const lastRow = last.data as (Omit<LastRecipe, 'macros'> & { macros: Partial<Macros> | null }) | null;

  return {
    name: firstName(user?.user_metadata as Record<string, unknown> | undefined),
    email: user?.email ?? null,
    profile,
    consumedToday: sumMacros(((cooked.data ?? []) as { macros: Partial<Macros> | null }[]).map((r) => r.macros)),
    pantryCount: pantryRows.length,
    nearExpiryCount: pantryRows.filter((r) => isNearExpiry(r.expires_at, now)).length,
    recipesCount: recipesCount.count ?? 0,
    lastRecipe: lastRow ? { ...lastRow, macros: sumMacros([lastRow.macros]) } : null,
    avatarUrl,
  };
}
