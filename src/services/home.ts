import { isNearExpiry, type NutritionProfileInput } from '../domain';
import { firstName, startOfLocalDayIso, sumMacros, type Macros } from '../domain/home';
import { supabase } from './supabase';

export interface LastRecipe {
  id?: string;
  title: string;
  prep_time_minutes: number | null;
  created_at: string;
  macros: Macros;
}

/** Dados que aparecem na hora (sessão em cache + 1 leitura do perfil). */
export interface HomeIdentity {
  name: string | null;
  email: string | null;
  profile: NutritionProfileInput | null;
  avatarUrl: string | null;
}

/** Números/agregados da tela inicial, carregados depois (não bloqueiam a tela). */
export interface HomeStats {
  consumedToday: Macros;
  pantryCount: number;
  nearExpiryCount: number;
  recipesCount: number;
  lastRecipe: LastRecipe | null;
}

export interface HomeData extends HomeIdentity, HomeStats {}

/**
 * Identidade do usuário: nome e e-mail vêm da sessão em cache (sem rede) e o resto de UMA
 * leitura da linha do perfil (metas + avatar juntos, em vez de duas consultas). É rápido, então
 * a tela inicial pode renderizar com isso antes de os números pesados chegarem.
 */
export async function getHomeIdentity(): Promise<HomeIdentity> {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user ?? null;

  let profile: NutritionProfileInput | null = null;
  let avatarUrl: string | null = null;
  const { data, error } = await supabase
    .from('user_nutrition_profiles')
    .select('goal, daily_kcal_target, protein_target_g, carbs_target_g, fat_target_g, restrictions, weight_kg, height_cm, avatar_url')
    .maybeSingle();
  if (!error && data) {
    avatarUrl = (data.avatar_url as string | null) ?? null;
    if (data.goal) {
      profile = {
        goal: data.goal,
        daily_kcal_target: data.daily_kcal_target ?? 0,
        protein_target_g: data.protein_target_g ?? 0,
        carbs_target_g: data.carbs_target_g ?? 0,
        fat_target_g: data.fat_target_g ?? 0,
        restrictions: Array.isArray(data.restrictions) ? (data.restrictions as string[]) : [],
        weight_kg: data.weight_kg == null ? null : Number(data.weight_kg),
        height_cm: data.height_cm == null ? null : Number(data.height_cm),
      };
    }
  }

  return {
    name: firstName(user?.user_metadata as Record<string, unknown> | undefined),
    email: user?.email ?? null,
    profile,
    avatarUrl,
  };
}

/** Contagens e agregados (despensa, consumo de hoje, receitas). Carregado em paralelo e sem bloquear. */
export async function getHomeStats(now: Date = new Date()): Promise<HomeStats> {
  const [pantry, cooked, recipesCount, last] = await Promise.all([
    supabase.from('pantry_items').select('expires_at').is('archived_at', null).gt('quantity', 0),
    supabase.from('generated_recipes').select('macros').gte('cooked_at', startOfLocalDayIso(now)),
    supabase.from('generated_recipes').select('id', { count: 'exact', head: true }),
    supabase
      .from('generated_recipes')
      .select('id, title, prep_time_minutes, created_at, macros')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const pantryRows = (pantry.data ?? []) as { expires_at: string | null }[];
  const lastRow = last.data as (Omit<LastRecipe, 'macros'> & { macros: Partial<Macros> | null }) | null;

  return {
    consumedToday: sumMacros(((cooked.data ?? []) as { macros: Partial<Macros> | null }[]).map((r) => r.macros)),
    pantryCount: pantryRows.length,
    nearExpiryCount: pantryRows.filter((r) => isNearExpiry(r.expires_at, now)).length,
    recipesCount: recipesCount.count ?? 0,
    lastRecipe: lastRow ? { ...lastRow, macros: sumMacros([lastRow.macros]) } : null,
  };
}

const EMPTY_STATS: HomeStats = {
  consumedToday: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  pantryCount: 0,
  nearExpiryCount: 0,
  recipesCount: 0,
  lastRecipe: null,
};

/** Compatível com quem usava uma chamada só: identidade + estatísticas juntas. */
export async function getHomeData(now: Date = new Date()): Promise<HomeData> {
  const [identity, stats] = await Promise.all([getHomeIdentity(), getHomeStats(now).catch(() => EMPTY_STATS)]);
  return { ...identity, ...stats };
}
