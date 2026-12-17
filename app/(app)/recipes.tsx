import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { relativeDay, startOfLocalDayIso } from '../../src/domain/home';
import {
  FILTERS,
  groupByCookedDay,
  groupByMeal,
  ingredientAmount,
  pantryMatch,
  perPortion,
  recipeMeta,
  recipeTags,
  visibleRecipes,
  type RecipeFilter,
  type SavedRecipe,
} from '../../src/domain/recipes-view';
import { ArrowRightIcon, BookmarkIcon, CheckIcon, ChefHatIcon, ChevronDownIcon, PlusIcon, SearchIcon, SparkIcon, StarIcon, XIcon } from '../../src/components/icons';
import { CookingMode } from '../../src/components/CookingMode';
import { REVIEW_MAX, scaleFactor, scaleQuantity, servingOptions, validateRating } from '../../src/domain/cooking';
import { GLOW, GridBackground, Rise } from '../../src/components/motion';
import { getAiPreferences } from '../../src/services/aiPreferences';
import { getHomeData } from '../../src/services/home';
import { listActivePantry } from '../../src/services/pantry';
import { isNearExpiry } from '../../src/domain';
import { remaining as remainingOf } from '../../src/domain/home';
import { parseQuantity } from '../../src/domain/pantry-view';
import {
  GENERATION_MODES,
  MEALPREP_MAX_DAYS,
  MEALPREP_MIN_DAYS,
  type GenerationModeId,
} from '../../supabase/functions/_shared/generation-modes';
import {
  CRAVINGS,
  CRAVING_TEXT_MAX,
  cleanCravingText,
  type CravingId,
} from '../../supabase/functions/_shared/cravings';
import { consumeRecipe, type ConsumeResult } from '../../src/services/consumption';
import {
  MEAL_TYPES,
  activePantryIds,
  generateRecipes,
  getAiUsageToday,
  listRecipes,
  rateRecipe,
  setFavorite,
  suggestSubstitutes,
  applySubstitute,
  type GenerateRecipesParams,
  type GenerateRecipesResult,
  type MealType,
  type Substitute,
  type SubstituteResult,
} from '../../src/services/recipes';
import { isCurrentUserAdmin } from '../../src/services/admin';
import { remainingLabel } from '../../supabase/functions/_shared/ai-quota';
import { addMissingFromRecipe, shoppingErrorCode } from '../../src/services/shopping';
import { signOut } from '../../src/services/auth';
import { NoticeDialog, useNotice } from '../../src/components/NoticeDialog';
import { noticeFor, type Notice, type NoticeAction, type NoticeContext } from '../../src/domain/notices';

/** Mostra um pop-up de aviso; `retry` é o que "Tentar de novo" executa. */
type Notify = (notice: Notice, retry?: () => void) => void;
import { fontMono, fontSans } from '../../src/theme/fonts';

const INK = '#070B09';
const MINT = '#34E5A0';
const MUTED = '#8A9890';

/** Operações de dados da tela. A tela real usa o Supabase. */
export interface RecipesApi {
  list(): Promise<SavedRecipe[]>;
  pantryIds(): Promise<Set<string>>;
  setFavorite(id: string, favorite: boolean): Promise<void>;
  generate(params: GenerateRecipesParams): Promise<GenerateRecipesResult>;
  consume(id: string, servings?: number): Promise<ConsumeResult>;
  rate(id: string, stars: number, review: string | null): Promise<void>;
  /** Gerações de IA usadas hoje e o limite diário. */
  usage(): Promise<{ used: number; limit: number; remaining: number }>;
  /** Administradores não têm limite diário. */
  isAdmin(): Promise<boolean>;
  addMissingToList(
    recipeId: string,
    ingredients: SavedRecipe['ingredients'],
  ): Promise<{ added: number; alreadyThere: number }>;
  /** Até 3 trocas para um ingrediente, com itens da despensa, sem quebrar os macros. */
  suggestSubstitutes(recipeId: string, ingredientIndex: number): Promise<SubstituteResult>;
  /** Aplica a troca escolhida na receita salva. */
  applySubstitute(recipe: SavedRecipe, ingredientIndex: number, s: Substitute): Promise<SavedRecipe>;
  startWithAlmostMode(): Promise<boolean>;
  /** Nomes dos itens da despensa que vencem em até 3 dias (modo Vence Logo). */
  nearExpiryNames(): Promise<string[]>;
  /** O que falta das metas de hoje (botão "Usar o que falta hoje" do Fecha Macro). */
  remainingToday(): Promise<{ kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null>;
}

const supabaseApi: RecipesApi = {
  list: () => listRecipes(),
  pantryIds: activePantryIds,
  setFavorite,
  generate: generateRecipes,
  consume: consumeRecipe,
  rate: rateRecipe,
  usage: getAiUsageToday,
  isAdmin: () => isCurrentUserAdmin().catch(() => false),
  addMissingToList: addMissingFromRecipe,
  suggestSubstitutes,
  applySubstitute,
  startWithAlmostMode: () => getAiPreferences().then((p) => !p.only_pantry),
  async nearExpiryNames() {
    const r = await listActivePantry();
    if (!r.ok) return [];
    const today = new Date();
    return r.value.filter((i) => isNearExpiry(i.expires_at, today)).map((i) => i.name);
  },
  async remainingToday() {
    const d = await getHomeData();
    const p = d.profile;
    if (!p || p.daily_kcal_target <= 0) return null;
    const c = d.consumedToday;
    return {
      kcal: remainingOf(c.kcal, p.daily_kcal_target),
      protein_g: remainingOf(c.protein_g, p.protein_target_g),
      carbs_g: remainingOf(c.carbs_g, p.carbs_target_g),
      fat_g: remainingOf(c.fat_g, p.fat_target_g),
    };
  },
};

const MODE_IDS = GENERATION_MODES.map((m) => m.id) as string[];

export default function RecipesScreen() {
  const { open, generate, mode, auto } = useLocalSearchParams<{ open?: string; generate?: string; mode?: string; auto?: string }>();
  const initialMode = mode && MODE_IDS.includes(mode) ? (mode as GenerationModeId) : 'normal';
  return (
    <RecipesView
      api={supabaseApi}
      initialOpenId={open ?? null}
      startWithPanel={generate === '1' || initialMode !== 'normal'}
      initialMode={initialMode}
      autoGenerate={auto === '1'}
    />
  );
}

/** Só a confirmação de sucesso fica inline. Erros e avisos vão para o pop-up (noticeFor). */
function generateSuccessText(result: GenerateRecipesResult): string | null {
  if (!result.ok || result.reason || result.recipes.length === 0) return null;
  const n = result.recipes.length;
  return `${n} ${n === 1 ? 'receita nova adicionada' : 'receitas novas adicionadas'} à sua lista.`;
}

/** Notice de uma geração que não terminou em receitas novas, ou null se foi sucesso. */
function generateNotice(
  result: GenerateRecipesResult,
  ctx: NoticeContext,
  usage: { used: number; limit: number } | null,
): Notice | null {
  if (!result.ok) {
    const c: NoticeContext = { ...ctx, retryAfterS: result.retryAfterS };
    if (result.code === 'quota_exceeded' && usage && result.resetsAt) {
      c.used = usage.used;
      c.limit = usage.limit;
      c.resetsAt = result.resetsAt;
    }
    return noticeFor('generate', result.code, c);
  }
  if (result.reason) return noticeFor('generate', result.reason, ctx);
  if (result.recipes.length === 0) return noticeFor('generate', 'no_recipes', ctx);
  return null;
}

type Tone = 'primary' | 'accent' | 'base';

function MacroCell({ label, value, unit, tone, large }: { label: string; value: number; unit: string; tone: Tone; large?: boolean }) {
  const box = tone === 'primary' ? 'bg-mint' : tone === 'accent' ? 'border border-mint/40 bg-mint-soft' : 'border border-line bg-surface';
  const labelColor = tone === 'primary' ? 'text-ink/70' : tone === 'accent' ? 'text-mint' : 'text-muted';
  return (
    <View className={`min-w-0 flex-1 gap-1 ${large ? 'rounded-2xl p-4' : 'rounded-xl p-2.5'} ${box}`}>
      <Text numberOfLines={1} className={`text-[10px] font-semibold uppercase tracking-wider ${labelColor} ${fontSans}`}>
        {label}
      </Text>
      <Text numberOfLines={1} className={`font-semibold ${large ? 'text-2xl' : 'text-base'} ${tone === 'primary' ? 'text-ink' : 'text-fg'} ${fontMono}`}>
        {Math.round(value)}
        {unit ? <Text className={`text-xs ${tone === 'primary' ? 'text-ink/60' : 'text-muted'}`}>{unit}</Text> : null}
      </Text>
    </View>
  );
}

function Macros({ r, large }: { r: SavedRecipe; large?: boolean }) {
  return (
    <View className={`flex-row ${large ? 'flex-wrap gap-3' : 'gap-2'}`} accessibilityLabel="Macros por porção">
      <MacroCell label="Kcal" value={r.macros.kcal} unit="" tone="primary" large={large} />
      <MacroCell label="Prot" value={r.macros.protein_g} unit="g" tone="accent" large={large} />
      <MacroCell label="Carbo" value={r.macros.carbs_g} unit="g" tone="base" large={large} />
      <MacroCell label="Gord" value={r.macros.fat_g} unit="g" tone="base" large={large} />
    </View>
  );
}

function Toggle({ value }: { value: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      className={`h-6 w-11 justify-center rounded-full px-0.5 ${value ? 'bg-mint' : 'bg-line'}`}
    >
      <View className={`h-5 w-5 rounded-full ${value ? 'bg-ink' : 'bg-fg'}`} style={{ transform: [{ translateX: value ? 20 : 0 }] }} />
    </View>
  );
}

/** O desejo ("o que você quer comer") não combina com Fecha Macro e Vence Logo, que já definem o objetivo. */
const cravingAllowed = (m: GenerationModeId) => m === 'normal' || m === 'quick' || m === 'mealprep';

function GeneratePanel({
  api,
  sm,
  onGenerated,
  onClose,
  initialMode = 'normal',
  autoStart = false,
  usage = null,
  isAdmin = false,
  onAttempt,
  notify,
  almostSignal = 0,
}: {
  notify: Notify;
  /** Muda quando um aviso pede para ligar o Modo Quase. */
  almostSignal?: number;
  api: RecipesApi;
  sm: boolean;
  onGenerated: (recipes: SavedRecipe[]) => void;
  onClose: () => void;
  initialMode?: GenerationModeId;
  autoStart?: boolean;
  usage?: { used: number; limit: number; remaining: number } | null;
  isAdmin?: boolean;
  /** Chamado depois de cada tentativa, para recarregar o uso do dia. */
  onAttempt?: () => void;
}) {
  const [mealType, setMealType] = useState<MealType>('almoço');
  const [almostMode, setAlmostMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GenerateRecipesResult | null>(null);
  const [mode, setMode] = useState<GenerationModeId>(initialMode);
  const [days, setDays] = useState(5);
  const [macroText, setMacroText] = useState({ protein_g: '', carbs_g: '', fat_g: '', kcal: '' });
  const [expiring, setExpiring] = useState<string[] | null>(null);
  const [fillingMacros, setFillingMacros] = useState(false);

  useEffect(() => {
    api.nearExpiryNames().then(setExpiring).catch(() => setExpiring([]));
  }, [api]);

  const macroTarget = {
    protein_g: macroText.protein_g.trim() ? parseQuantity(macroText.protein_g) : null,
    carbs_g: macroText.carbs_g.trim() ? parseQuantity(macroText.carbs_g) : null,
    fat_g: macroText.fat_g.trim() ? parseQuantity(macroText.fat_g) : null,
    kcal: macroText.kcal.trim() ? parseQuantity(macroText.kcal) : null,
  };
  const macroValues = Object.values(macroTarget).filter((v): v is number => v !== null);
  const macroInvalid = macroValues.some((v) => !Number.isFinite(v) || v < 0);
  const macroReady = !macroInvalid && macroValues.some((v) => v > 0);
  const limitReached = !isAdmin && usage !== null && usage.remaining === 0;
  const canGenerate =
    !busy && !limitReached && (mode !== 'macro' || macroReady) && (mode !== 'expiring' || (expiring !== null && expiring.length > 0));

  async function fillRemaining() {
    setFillingMacros(true);
    const r = await api.remainingToday().catch(() => null);
    setFillingMacros(false);
    if (!r) return;
    setMacroText({
      protein_g: r.protein_g ? String(r.protein_g) : '',
      carbs_g: r.carbs_g ? String(r.carbs_g) : '',
      fat_g: r.fat_g ? String(r.fat_g) : '',
      kcal: r.kcal ? String(r.kcal) : '',
    });
  }
  // Modo sugestão: null = sem desejo; 'other' = texto livre.
  const [cravingId, setCravingId] = useState<CravingId | 'other' | null>(null);
  const [customCraving, setCustomCraving] = useState('');

  // "Usar só o que tenho na despensa" desligado em Configurar IA: abre com o Modo Quase ligado.
  useEffect(() => {
    api.startWithAlmostMode().then(setAlmostMode).catch(() => {});
  }, [api]);

  useEffect(() => {
    if (almostSignal > 0) setAlmostMode(true);
  }, [almostSignal]);

  async function generate() {
    if (!canGenerate) return;
    setBusy(true);
    setResult(null);
    const useCraving = cravingAllowed(mode);
    let r: GenerateRecipesResult;
    try {
      r = await api.generate({
        meal_type: mealType,
        almost_mode: almostMode,
        day_start: startOfLocalDayIso(new Date()),
        craving_id: useCraving && cravingId && cravingId !== 'other' ? cravingId : null,
        craving_text: useCraving && cravingId === 'other' && cravingText ? cravingText : null,
        mode,
        mealprep_days: days,
        macro_target: macroTarget,
      });
    } catch {
      r = { ok: false, code: 'unknown', message: '' };
    }
    setBusy(false);
    setResult(r);
    onAttempt?.();
    const n = generateNotice(r, { mode, craving: useCraving ? cravingName : null, almostMode }, usage);
    if (n) notify(n, generate);
    if (r.ok && r.recipes.length > 0) {
      const now = new Date().toISOString();
      onGenerated(
        r.recipes
          .filter((x) => x.id)
          .map((x) => ({
            id: x.id!,
            title: x.title,
            meal_type: mealType,
            generation_mode: x.generation_mode ?? mode,
            prep_time_minutes: x.prep_time_minutes,
            servings: x.servings ?? null,
            ingredients: x.ingredients,
            instructions: x.instructions,
            macros: x.macros,
            is_favorite: false,
            cooked_at: null,
            created_at: now,
            priority_reason: x.priority_reason,
            difficulty: x.difficulty,
          })),
      );
    }
  }

  const cravingText = cravingId === 'other' ? cleanCravingText(customCraving) : '';
  const cravingName =
    cravingId === 'other' ? cravingText.toLowerCase() || null : CRAVINGS.find((c) => c.id === cravingId)?.label.toLowerCase() ?? null;
  const successText = result ? generateSuccessText(result) : null;
  const failed = !!result && !result.ok && result.code !== 'quota_exceeded' && result.code !== 'cooldown';

  // Atalho de um clique (ex.: "Vence logo" vindo da Despensa): gera assim que os dados chegam.
  const [autoStarted, setAutoStarted] = useState(false);
  useEffect(() => {
    if (!autoStart || autoStarted || expiring === null) return;
    setAutoStarted(true);
    generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, autoStarted, expiring]);

  return (
    <View accessibilityLabel="Gerar nova receita" className="gap-4 rounded-3xl border border-mint/30 bg-mint-soft p-4 md:p-5">
      <View className="flex-row items-center justify-between">
        <Text className={`font-semibold text-fg ${fontSans}`}>Nova receita</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={onClose} hitSlop={8} className="rounded-lg p-1">
          <XIcon />
        </Pressable>
      </View>

      <View className="gap-2">
        <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>Modo</Text>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel="Modo de geração">
          {GENERATION_MODES.map((m) => {
            const on = m.id === mode;
            const badge = m.id === 'expiring' && expiring && expiring.length > 0 ? expiring.length : null;
            return (
              <Pressable
                key={m.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${m.label}: ${m.description}`}
                onPress={() => {
                  setMode(m.id);
                  setResult(null);
                }}
                className={`h-9 flex-row items-center gap-1.5 rounded-full border px-4 ${on ? 'border-mint bg-mint' : 'border-line bg-ink/40'}`}
              >
                <Text className={`text-sm ${on ? 'font-medium text-ink' : 'text-muted'} ${fontSans}`}>{m.label}</Text>
                {badge !== null && (
                  <View className={`min-w-[18px] items-center rounded-full px-1.5 ${on ? 'bg-ink/20' : 'bg-warn/20'}`}>
                    <Text className={`text-[10px] font-semibold ${on ? 'text-ink' : 'text-warn'} ${fontMono}`}>{badge}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
        <Text className={`text-xs leading-relaxed text-muted ${fontSans}`}>
          {GENERATION_MODES.find((m) => m.id === mode)?.description}
        </Text>
      </View>

      <View className="gap-2">
        <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>Refeição</Text>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel="Refeição">
          {MEAL_TYPES.map((m) => {
            const on = m === mealType;
            return (
              <Pressable
                key={m}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setMealType(m)}
                className={`h-9 justify-center rounded-full border px-4 ${on ? 'border-mint bg-mint' : 'border-line bg-ink/40'}`}
              >
                <Text className={`text-sm ${on ? 'font-medium text-ink' : 'text-muted'} ${fontSans}`}>{m.charAt(0).toUpperCase() + m.slice(1)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {mode === 'mealprep' && (
        <View className="flex-row items-center justify-between gap-3 rounded-2xl border border-line bg-ink/40 p-4">
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className={`text-sm font-medium text-fg ${fontSans}`}>Quantos potes?</Text>
            <Text className={`text-xs text-muted ${fontSans}`}>Um por dia. A IA divide as quantidades por pote.</Text>
          </View>
          <View className="flex-row items-center gap-1 rounded-xl border border-line bg-ink/40 p-1" accessibilityLabel="Quantidade de potes">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Menos potes"
              disabled={days <= MEALPREP_MIN_DAYS}
              onPress={() => setDays((d) => Math.max(MEALPREP_MIN_DAYS, d - 1))}
              className={`h-9 w-9 items-center justify-center rounded-lg ${days <= MEALPREP_MIN_DAYS ? 'opacity-40' : ''}`}
            >
              <View className="h-0.5 w-3.5 rounded-full bg-muted" />
            </Pressable>
            <Text accessibilityLiveRegion="polite" className={`w-10 text-center text-lg font-semibold text-fg ${fontMono}`}>
              {days}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mais potes"
              disabled={days >= MEALPREP_MAX_DAYS}
              onPress={() => setDays((d) => Math.min(MEALPREP_MAX_DAYS, d + 1))}
              className={`h-9 w-9 items-center justify-center rounded-lg ${days >= MEALPREP_MAX_DAYS ? 'opacity-40' : ''}`}
            >
              <PlusIcon size={16} color={MUTED} />
            </Pressable>
          </View>
        </View>
      )}

      {mode === 'macro' && (
        <View className="gap-3 rounded-2xl border border-line bg-ink/40 p-4">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text className={`text-sm font-medium text-fg ${fontSans}`}>Quanto falta para fechar o dia?</Text>
            <Pressable accessibilityRole="button" disabled={fillingMacros} onPress={fillRemaining} className="flex-row items-center gap-1.5">
              {fillingMacros && <ActivityIndicator size="small" color={MINT} />}
              <Text className={`text-xs font-semibold text-mint ${fontSans}`}>Usar o que falta hoje</Text>
            </Pressable>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {(
              [
                ['protein_g', 'Proteína', 'g'],
                ['carbs_g', 'Carbo', 'g'],
                ['fat_g', 'Gordura', 'g'],
                ['kcal', 'Kcal', ''],
              ] as const
            ).map(([key, label, unit]) => (
              <View key={key} className="min-w-[96px] flex-1 gap-1">
                <Text className={`text-xs text-muted ${fontSans}`}>{label}</Text>
                <View className="h-11 flex-row items-center rounded-xl border border-line bg-ink/60 px-3">
                  <TextInput
                    accessibilityLabel={`${label} que falta${unit ? ` em ${unit}` : ''}`}
                    keyboardType="decimal-pad"
                    inputMode="decimal"
                    placeholder="—"
                    placeholderTextColor="rgba(138,152,144,0.5)"
                    value={macroText[key]}
                    onChangeText={(t) => setMacroText((m) => ({ ...m, [key]: t }))}
                    className={`min-w-0 flex-1 text-fg outline-none ${fontMono}`}
                  />
                  {unit ? <Text className={`text-xs text-muted ${fontSans}`}>{unit}</Text> : null}
                </View>
              </View>
            ))}
          </View>
          <Text className={`text-xs leading-relaxed ${macroInvalid ? 'text-danger' : 'text-muted'} ${fontSans}`}>
            {macroInvalid
              ? 'Use só números. Ex.: 40 de proteína e 15 de carbo.'
              : 'Preencha só o que importa. A receita vem em 1 porção, a no máximo 5 g (ou 15%) de cada número.'}
          </Text>
        </View>
      )}

      {mode === 'expiring' && (
        <View
          className={`gap-1 rounded-2xl border p-4 ${expiring && expiring.length > 0 ? 'border-warn/40 bg-warn-soft' : 'border-line bg-ink/40'}`}
        >
          {expiring === null ? (
            <ActivityIndicator color={MINT} />
          ) : expiring.length > 0 ? (
            <>
              <Text className={`text-sm font-medium text-warn ${fontSans}`}>
                {expiring.length} {expiring.length === 1 ? 'item vence' : 'itens vencem'} em até 3 dias
              </Text>
              <Text className={`text-sm text-fg/90 ${fontSans}`}>{expiring.join(', ')}</Text>
            </>
          ) : (
            <Text className={`text-sm text-muted ${fontSans}`}>
              Nada vencendo nos próximos 3 dias. Cadastre a validade dos itens na Despensa para usar este modo.
            </Text>
          )}
        </View>
      )}

      {cravingAllowed(mode) && (
      <View className="gap-2">
        <View className="flex-row items-baseline justify-between gap-2">
          <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>O que você quer comer?</Text>
          <Text className={`text-xs text-muted ${fontSans}`}>Opcional</Text>
        </View>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel="O que você quer comer">
          {[...CRAVINGS.map((c) => ({ id: c.id as CravingId | 'other', label: c.label })), { id: 'other' as const, label: 'Outro…' }].map((c) => {
            const on = c.id === cravingId;
            return (
              <Pressable
                key={c.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                // Tocar de novo no desejo marcado volta para "sem desejo".
                onPress={() => setCravingId(on ? null : c.id)}
                className={`h-9 justify-center rounded-full border px-4 ${on ? 'border-mint bg-mint' : 'border-line bg-ink/40'}`}
              >
                <Text className={`text-sm ${on ? 'font-medium text-ink' : 'text-muted'} ${fontSans}`}>{c.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {cravingId === 'other' && (
          <View className="gap-1">
            <TextInput
              accessibilityLabel="Descreva o que você quer comer"
              placeholder="Ex.: strogonoff, escondidinho, panqueca…"
              placeholderTextColor="rgba(138,152,144,0.6)"
              value={customCraving}
              onChangeText={(t) => setCustomCraving(t.slice(0, CRAVING_TEXT_MAX))}
              maxLength={CRAVING_TEXT_MAX}
              autoFocus
              returnKeyType="go"
              onSubmitEditing={generate}
              className={`h-12 rounded-xl border border-line bg-ink/60 px-4 text-fg outline-none focus:border-mint/60 ${fontSans}`}
            />
            <Text className={`self-end text-xs text-muted ${fontMono}`}>
              {customCraving.length}/{CRAVING_TEXT_MAX}
            </Text>
          </View>
        )}
        {cravingName && (
          <Text className={`text-xs leading-relaxed text-muted ${fontSans}`}>
            A IA vai sugerir só receitas de <Text className="text-mint">{cravingName}</Text> com o que você tem.
          </Text>
        )}
      </View>
      )}

      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: almostMode }}
        accessibilityLabel="Modo Quase"
        accessibilityHint="Permite receitas com até 20% dos ingredientes faltando"
        onPress={() => setAlmostMode((v) => !v)}
        className="flex-row items-center justify-between gap-4 rounded-2xl border border-line bg-ink/40 p-4"
      >
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className={`text-sm font-medium text-fg ${fontSans}`}>Modo Quase</Text>
          <Text className={`text-xs leading-relaxed text-muted ${fontSans}`}>Permite receitas com até 20% dos ingredientes faltando.</Text>
        </View>
        <Toggle value={almostMode} />
      </Pressable>

      {successText && (
        <View accessibilityLiveRegion="polite" className="gap-2 rounded-2xl border border-mint/30 bg-ink/40 p-3">
          <Text className={`text-sm text-mint ${fontSans}`}>{successText}</Text>
        </View>
      )}

      {usage && !isAdmin && (
        <Text
          accessibilityLiveRegion="polite"
          className={`text-xs ${limitReached ? 'text-warn' : 'text-muted'} ${sm ? 'text-right' : ''} ${fontMono}`}
        >
          {limitReached ? 'Limite de hoje atingido' : remainingLabel(usage.used, usage.limit)}
        </Text>
      )}

      <View className={sm ? 'flex-row justify-end' : ''}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canGenerate, busy }}
          disabled={!canGenerate}
          onPress={generate}
          className={`h-12 flex-row items-center justify-center gap-2 rounded-xl bg-mint px-5 active:opacity-90 ${!canGenerate && !busy ? 'opacity-50' : ''}`}
        >
          {busy ? <ActivityIndicator color={INK} /> : <SparkIcon color={INK} />}
          <Text className={`font-semibold text-ink ${fontSans}`}>
            {busy
              ? 'A IA está cozinhando…'
              : failed
                ? 'Tentar novamente'
                : mode === 'mealprep'
                  ? `Montar ${days} marmitas`
                  : mode === 'macro'
                    ? 'Fechar os macros'
                    : mode === 'expiring'
                      ? 'Salvar esses itens'
                      : 'Gerar receitas'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function RecipeCard({
  r,
  basis,
  now,
  match,
  onToggleFavorite,
  onOpen,
}: {
  r: SavedRecipe;
  basis: string;
  now: Date;
  match: { have: number; total: number };
  onToggleFavorite: () => void;
  onOpen: () => void;
}) {
  const tags = recipeTags(r);
  return (
    <View className={`${basis} gap-5 rounded-3xl border border-line bg-surface p-5 hover:border-mint/40`}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1 gap-1">
          <Text className={`text-xs text-muted ${fontMono}`}>{recipeMeta(r, relativeDay(r.created_at, now))}</Text>
          <Text accessibilityRole="header" className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>
            {r.title}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: r.is_favorite }}
          accessibilityLabel={`${r.is_favorite ? 'Remover dos salvos' : 'Salvar'}: ${r.title}`}
          onPress={onToggleFavorite}
          className={`h-9 w-9 items-center justify-center rounded-xl border ${r.is_favorite ? 'border-mint/40 bg-mint-soft' : 'border-line hover:border-mint/40'}`}
        >
          <BookmarkIcon color={r.is_favorite ? MINT : MUTED} filled={r.is_favorite} />
        </Pressable>
      </View>

      {(tags.length > 0 || r.cooked_at) && (
        <View className="flex-row flex-wrap gap-2" accessibilityLabel="Categorias">
          {r.cooked_at && (
            <View className="flex-row items-center gap-1 rounded-lg border border-mint/40 bg-mint-soft px-2.5 py-1">
              <CheckIcon size={12} />
              <Text className={`text-xs text-mint ${fontSans}`}>Feita</Text>
            </View>
          )}
          {r.rating ? (
            <View
              accessibilityLabel={`Nota ${r.rating} de 5`}
              className="flex-row items-center gap-1 rounded-lg border border-warn/40 bg-warn-soft px-2.5 py-1"
            >
              <StarIcon size={12} filled />
              <Text className={`text-xs font-semibold text-warn ${fontMono}`}>{r.rating}</Text>
            </View>
          ) : null}
          {tags.map((t) => (
            <View key={t} className="rounded-lg border border-line px-2.5 py-1">
              <Text className={`text-xs text-fg/80 ${fontSans}`}>{t}</Text>
            </View>
          ))}
        </View>
      )}

      <Macros r={r} />

      <View className="flex-row items-center justify-between gap-3 border-t border-line pt-4">
        <Text className={`min-w-0 flex-1 text-xs text-muted ${fontSans}`}>
          {match.total > 0 ? `${match.have} de ${match.total} ingredientes na despensa` : 'Só itens básicos'}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Ver receita: ${r.title}`} onPress={onOpen} className="flex-row items-center gap-1 py-1 hover:gap-2">
          <Text className={`text-sm font-medium text-mint ${fontSans}`}>Ver receita</Text>
          <ArrowRightIcon size={16} color={MINT} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  );
}

/** "Jogar o que falta na lista": manda os itens faltantes (Modo Quase) para a lista de compras. */
function ShoppingButton({ r, api, missing }: { r: SavedRecipe; api: RecipesApi; missing: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const { added, alreadyThere } = await api.addMissingToList(r.id, r.ingredients);
      setDone(
        added === 0
          ? 'Esses itens já estavam na sua lista.'
          : `${added} ${added === 1 ? 'item foi' : 'itens foram'} para a lista${alreadyThere > 0 ? ` (${alreadyThere} já estava${alreadyThere > 1 ? 'm' : ''} lá)` : ''}.`,
      );
    } catch {
      setError('Não foi possível adicionar à lista. Tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <View accessibilityLiveRegion="polite" className="flex-row flex-wrap items-center justify-between gap-2 rounded-2xl border border-warn/40 bg-warn-soft p-4">
        <Text className={`min-w-0 flex-1 text-sm text-warn ${fontSans}`}>{done}</Text>
        <Pressable accessibilityRole="link" onPress={() => router.navigate('/shopping')}>
          <Text className={`text-sm font-semibold text-fg underline ${fontSans}`}>Ver lista</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="gap-2">
      {error && <Text className={`text-sm text-danger ${fontSans}`}>{error}</Text>}
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={add}
        className="h-12 flex-row items-center justify-center gap-2 rounded-2xl border border-warn/40 bg-warn-soft px-6"
      >
        {busy ? <ActivityIndicator color="#FFB84D" /> : <PlusIcon size={16} color="#FFB84D" />}
        <Text className={`font-semibold text-warn ${fontSans}`}>
          Jogar o que falta na lista ({missing} {missing === 1 ? 'item' : 'itens'})
        </Text>
      </Pressable>
    </View>
  );
}

function signed(n: number): string {
  const v = Math.round(n);
  return v > 0 ? `+${v}` : `${v}`;
}

/** "Trocar": até 3 opções da despensa, já validadas no servidor, sem quebrar os macros. */
function SwapPanel({
  r,
  index,
  api,
  onClose,
  onApplied,
  notify,
}: {
  notify: Notify;
  r: SavedRecipe;
  index: number;
  api: RecipesApi;
  onClose: () => void;
  onApplied: (next: SavedRecipe) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<SubstituteResult | null>(null);
  const [applying, setApplying] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    let res: SubstituteResult;
    try {
      res = await api.suggestSubstitutes(r.id, index);
    } catch (e) {
      res = { ok: false, code: shoppingErrorCode(e), message: '' };
    }
    setResult(res);
    setLoading(false);
    if (!res.ok) notify(noticeFor('substitute', res.code, { retryAfterS: res.retryAfterS }), load);
  }, [api, r.id, index, notify]);

  useEffect(() => {
    load();
  }, [load]);

  async function apply(s: Substitute, i: number) {
    if (applying !== null) return;
    setApplying(i);
    try {
      onApplied(await api.applySubstitute(r, index, s));
    } catch (e) {
      notify(noticeFor('substitute', shoppingErrorCode(e)), () => apply(s, i));
      setApplying(null);
    }
  }

  return (
    <View className="mt-2 gap-2 rounded-xl border border-line bg-surface p-3">
      <View className="flex-row items-center justify-between">
        <Text className={`text-sm font-semibold text-fg ${fontSans}`}>Trocar por algo da despensa</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar trocas" onPress={onClose} hitSlop={8}>
          <XIcon size={16} color={MUTED} />
        </Pressable>
      </View>
      {loading && <ActivityIndicator color={MINT} />}
      {!loading && result && !result.ok && (
        <View className="gap-2">
          <Pressable accessibilityRole="button" onPress={load} className="h-10 items-center justify-center rounded-xl border border-line">
            <Text className={`text-sm font-semibold text-fg ${fontSans}`}>Tentar de novo</Text>
          </Pressable>
        </View>
      )}
      {!loading && result && result.ok && result.substitutes.length === 0 && (
        <Text className={`text-sm text-muted ${fontSans}`}>Nenhum item da sua despensa serve para essa troca.</Text>
      )}
      {!loading &&
        result &&
        result.ok &&
        result.substitutes.map((s, i) => (
          <Pressable
            key={s.pantry_item_id}
            accessibilityRole="button"
            disabled={applying !== null}
            onPress={() => apply(s, i)}
            className="gap-1 rounded-xl border border-line p-3"
          >
            <View className="flex-row items-center justify-between gap-2">
              <Text className={`min-w-0 flex-1 text-sm font-semibold text-fg ${fontSans}`}>{s.name}</Text>
              {applying === i ? (
                <ActivityIndicator color={MINT} />
              ) : (
                <Text className={`text-sm text-fg ${fontMono}`}>{ingredientAmount({ quantity: s.quantity, unit: s.unit })}</Text>
              )}
            </View>
            <Text className={`text-xs text-muted ${fontSans}`}>{s.reason}</Text>
            <Text className={`text-xs text-muted ${fontMono}`}>
              {signed(s.macros.kcal - r.macros.kcal)} kcal · {signed(s.macros.protein_g - r.macros.protein_g)}g prot
            </Text>
          </Pressable>
        ))}
    </View>
  );
}

function RatingBox({
  r,
  api,
  onRated,
  notify,
}: {
  r: SavedRecipe;
  api: RecipesApi;
  onRated: (stars: number, review: string | null) => void;
  notify: Notify;
}) {
  const [stars, setStars] = useState(r.rating ?? 0);
  const [review, setReview] = useState(r.review ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = r.rating != null && stars === r.rating && (review.trim() || null) === (r.review ?? null);

  async function save() {
    const v = validateRating(stars, review);
    if (!v.ok) {
      setMsg({ ok: false, text: v.error });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await api.rate(r.id, v.stars, v.review);
      onRated(v.stars, v.review);
      setMsg({ ok: true, text: v.stars >= 4 ? 'Avaliação salva. Ela sobe no topo das salvas.' : 'Avaliação salva.' });
    } catch (e) {
      notify(noticeFor('rating', shoppingErrorCode(e)), save);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="gap-3 rounded-2xl border border-line bg-surface p-4">
      <Text accessibilityRole="header" className={`font-semibold text-fg ${fontSans}`}>
        Ficou bom?
      </Text>
      <View className="flex-row gap-1" accessibilityRole="radiogroup" accessibilityLabel="Nota de 1 a 5 estrelas">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityState={{ checked: stars === n }}
            accessibilityLabel={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`}
            onPress={() => {
              setStars(n);
              setMsg(null);
            }}
            hitSlop={4}
            className="h-11 w-11 items-center justify-center"
          >
            <StarIcon filled={n <= stars} />
          </Pressable>
        ))}
      </View>
      <TextInput
        accessibilityLabel="Comentário sobre a receita"
        placeholder="Ex.: coloquei mais 5 min na airfryer e ficou top"
        placeholderTextColor="rgba(138,152,144,0.6)"
        value={review}
        onChangeText={(t) => {
          setReview(t.slice(0, REVIEW_MAX));
          setMsg(null);
        }}
        maxLength={REVIEW_MAX}
        multiline
        className={`min-h-[64px] rounded-xl border border-line bg-ink/60 px-4 py-3 text-sm text-fg outline-none focus:border-mint/60 ${fontSans}`}
      />
      <View className="flex-row items-center justify-between gap-3">
        <Text className={`min-w-0 flex-1 text-xs ${msg ? (msg.ok ? 'text-mint' : 'text-danger') : 'text-muted'} ${fontSans}`}>
          {msg ? msg.text : `${review.length}/${REVIEW_MAX}`}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={busy || stars === 0 || saved}
          onPress={save}
          className={`h-10 flex-row items-center gap-2 rounded-xl px-4 ${stars === 0 || saved ? 'border border-line' : 'bg-mint'}`}
        >
          {busy && <ActivityIndicator size="small" color={INK} />}
          <Text className={`text-sm font-semibold ${stars === 0 || saved ? 'text-muted' : 'text-ink'} ${fontSans}`}>
            {saved ? 'Salva' : 'Salvar avaliação'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function CookButton({
  r,
  api,
  servings,
  onCooked,
  notify,
}: {
  notify: Notify;
  r: SavedRecipe;
  api: RecipesApi;
  servings: number;
  onCooked: (cookedAt: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConsumeResult | null>(null);

  if (r.cooked_at && !(result && result.ok)) {
    return (
      <View className="flex-row items-center gap-2 rounded-2xl border border-mint/30 bg-mint-soft p-4">
        <CheckIcon />
        <Text className={`text-sm text-mint ${fontSans}`}>
          Você fez essa receita {relativeDay(r.cooked_at, new Date())}. O estoque já foi atualizado.
        </Text>
      </View>
    );
  }

  if (result && result.ok) {
    const items = result.summary.pantry_items;
    return (
      <View accessibilityLiveRegion="polite" className="gap-3 rounded-2xl border border-mint/30 bg-mint-soft p-4">
        <View className="flex-row items-center gap-2">
          <CheckIcon />
          <Text className={`font-semibold text-mint ${fontSans}`}>Receita feita. Bom apetite!</Text>
        </View>
        {items.length > 0 && (
          <View className="gap-1">
            <Text className={`text-xs font-medium uppercase tracking-wider text-muted ${fontSans}`}>Estoque atualizado</Text>
            {items.map((p) => (
              <Text key={p.id} className={`text-sm text-fg/90 ${fontSans}`}>
                {p.name}: <Text className={fontMono}>{ingredientAmount(p)}</Text>
                {p.quantity <= 0 ? <Text className="text-warn"> (acabou)</Text> : null}
              </Text>
            ))}
          </View>
        )}
      </View>
    );
  }

  async function cook() {
    setBusy(true);
    const res = await api.consume(r.id, servings).catch(
      (): ConsumeResult => ({ ok: false, code: 'unknown', message: 'Não foi possível registrar a receita. Tente novamente.' }),
    );
    setBusy(false);
    setResult(res);
    if (res.ok) onCooked(res.summary.cooked_at || new Date().toISOString());
    else {
      notify(noticeFor('consume', res.code, { item: res.item }), cook);
      if (res.code === 'already_cooked') onCooked(new Date().toISOString());
    }
  }

  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Desconta os ingredientes da despensa e soma os macros ao seu dia"
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={cook}
        className="h-12 flex-row items-center justify-center gap-2 rounded-2xl bg-mint px-6 active:opacity-90"
        style={GLOW}
      >
        {busy ? <ActivityIndicator color={INK} /> : <CheckIcon color={INK} />}
        <Text className={`font-semibold text-ink ${fontSans}`}>
          {busy ? 'Registrando…' : `Fiz essa receita (${servings} ${servings > 1 ? 'porções' : 'porção'})`}
        </Text>
      </Pressable>
    </View>
  );
}

function Detail({
  r,
  api,
  onClose,
  onCooked,
  onRated,
  onSubstituted,
  notify,
}: {
  notify: Notify;
  r: SavedRecipe;
  api: RecipesApi;
  onClose: () => void;
  onCooked: (cookedAt: string) => void;
  onRated: (stars: number, review: string | null) => void;
  onSubstituted: (next: SavedRecipe) => void;
}) {
  // Substituição Inteligente: índice do ingrediente com o painel "Trocar" aberto.
  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const isMissing = (i: SavedRecipe['ingredients'][number]) => !i.in_stock && !i.is_staple;
  const base = r.servings && r.servings > 0 ? r.servings : 1;
  // Rendimento dinâmico: escolhe quantas porções fazer; as quantidades e a baixa acompanham.
  const [servings, setServings] = useState(base);
  const [cooking, setCooking] = useState(false);
  const factor = scaleFactor(base, servings);
  const isMealPrep = r.generation_mode === 'mealprep' && servings > 1;
  const missingCount = r.ingredients.filter(isMissing).length;
  const cookButton = <CookButton r={r} api={api} servings={servings} onCooked={onCooked} notify={notify} />;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center p-4" style={{ backgroundColor: 'rgba(7,11,9,0.75)' }}>
        <Pressable accessibilityLabel="Fechar" onPress={onClose} className="absolute inset-0" />
        <View
          accessibilityViewIsModal
          className="w-full max-w-[640px] overflow-hidden rounded-3xl border border-line bg-ink"
          style={{ maxHeight: '88%' }}
        >
          <View className="flex-row items-start justify-between gap-4 border-b border-line p-5 md:p-6">
            <View className="min-w-0 flex-1 gap-1">
              <Text className={`text-xs text-muted ${fontMono}`}>
                {[recipeMeta(r), r.generation_mode === 'mealprep' ? 'valores por pote' : 'valores por porção'].filter(Boolean).join(' · ')}
              </Text>
              <Text accessibilityRole="header" className={`text-2xl font-semibold tracking-tight text-fg ${fontSans}`}>
                {r.title}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              onPress={onClose}
              className="h-9 w-9 items-center justify-center rounded-xl border border-line"
            >
              <XIcon />
            </Pressable>
          </View>

          <ScrollView contentContainerClassName="gap-6 p-5 md:p-6">
            <Macros r={r} large />

            {!r.cooked_at && (
              <View className="flex-row flex-wrap items-center justify-between gap-3">
                <View className="gap-0.5">
                  <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>{r.generation_mode === 'mealprep' ? 'Potes' : 'Rendimento'}</Text>
                  <Text className={`text-xs text-muted ${fontSans}`}>As quantidades e a baixa no estoque acompanham.</Text>
                </View>
                <View className="flex-row gap-1 rounded-xl border border-line bg-ink/40 p-1" accessibilityRole="radiogroup" accessibilityLabel="Porções">
                  {servingOptions(r.servings).map((n) => {
                    const on = n === servings;
                    return (
                      <Pressable
                        key={n}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={`${n} ${n > 1 ? 'porções' : 'porção'}`}
                        onPress={() => setServings(n)}
                        className={`h-9 min-w-[44px] items-center justify-center rounded-lg px-3 ${on ? 'bg-mint' : ''}`}
                      >
                        <Text className={`text-sm ${on ? 'font-semibold text-ink' : 'text-muted'} ${fontMono}`}>{n}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {r.priority_reason ? (
              <Text className={`text-sm italic leading-relaxed text-muted ${fontSans}`}>{r.priority_reason}</Text>
            ) : null}

            <View className="gap-3">
              <Text accessibilityRole="header" className={`text-sm font-medium text-fg/80 ${fontSans}`}>
                Ingredientes
              </Text>
              {!r.cooked_at && r.ingredients.some((i) => !i.is_staple) && (
                <Text className={`-mt-1 text-xs text-muted ${fontSans}`}>Não tem ou não quer algum? Toque em "Trocar".</Text>
              )}
              {r.ingredients.map((i, idx) => (
                <View key={`${i.name}-${idx}`} className="gap-2">
                <View
                  className={`flex-row items-center gap-3 rounded-xl border px-4 py-3 ${isMissing(i) ? 'border-warn/40 bg-warn-soft' : 'border-line bg-surface'}`}
                >
                  <View className={`h-1.5 w-1.5 rounded-full ${isMissing(i) ? 'bg-warn' : 'bg-mint'}`} />
                  <Text className={`min-w-0 flex-1 text-sm text-fg ${fontSans}`}>
                    {i.name}
                    {isMissing(i) ? <Text className="text-warn"> · comprar</Text> : i.is_staple ? <Text className="text-muted"> · básico</Text> : null}
                  </Text>
                  <View className="items-end">
                    <Text className={`text-xs ${factor !== 1 ? 'text-fg' : 'text-muted'} ${fontMono}`}>
                      {ingredientAmount({ quantity: scaleQuantity(i.quantity, factor), unit: i.unit })}
                    </Text>
                    {isMealPrep && !i.is_staple && (
                      <Text className={`text-[10px] text-mint ${fontMono}`}>
                        {ingredientAmount({ quantity: perPortion(i.quantity, base), unit: i.unit })}/pote
                      </Text>
                    )}
                  </View>
                  {!r.cooked_at && !i.is_staple && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Trocar ${i.name}`}
                      accessibilityState={{ expanded: swapIdx === idx }}
                      onPress={() => setSwapIdx(swapIdx === idx ? null : idx)}
                      hitSlop={6}
                      className={`h-8 items-center justify-center rounded-lg border px-2.5 ${swapIdx === idx ? 'border-mint/60 bg-mint-soft' : 'border-line'}`}
                    >
                      <Text className={`text-xs font-medium ${swapIdx === idx ? 'text-mint' : 'text-muted'} ${fontSans}`}>Trocar</Text>
                    </Pressable>
                  )}
                </View>
                {swapIdx === idx && (
                  <SwapPanel
                    r={r}
                    index={idx}
                    api={api}
                    notify={notify}
                    onClose={() => setSwapIdx(null)}
                    onApplied={(next) => {
                      setSwapIdx(null);
                      onSubstituted(next);
                    }}
                  />
                )}
                </View>
              ))}
            </View>

            <View className="gap-3">
              <Text accessibilityRole="header" className={`text-sm font-medium text-fg/80 ${fontSans}`}>
                Modo de preparo
              </Text>
              {r.instructions.map((s, idx) => (
                <View key={idx} className="flex-row gap-3">
                  <View className="h-6 w-6 items-center justify-center rounded-lg bg-mint-soft">
                    <Text className={`text-xs font-semibold text-mint ${fontMono}`}>{idx + 1}</Text>
                  </View>
                  <Text className={`min-w-0 flex-1 text-sm leading-relaxed text-fg/90 ${fontSans}`}>{s}</Text>
                </View>
              ))}
            </View>

            {missingCount > 0 && <ShoppingButton r={r} api={api} missing={missingCount} />}

            {!r.cooked_at && r.instructions.length > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Abre o passo a passo em tela cheia, com timer e tela sempre acesa"
                onPress={() => setCooking(true)}
                className="h-12 flex-row items-center justify-center gap-2 rounded-2xl border border-mint/40 bg-mint-soft px-6"
              >
                <ChefHatIcon size={18} color={MINT} />
                <Text className={`font-semibold text-mint ${fontSans}`}>Começar a preparar</Text>
              </Pressable>
            )}

            {cookButton}

            {r.cooked_at && <RatingBox r={r} api={api} onRated={onRated} notify={notify} />}
          </ScrollView>
        </View>
      </View>
      {cooking && (
        <CookingMode recipe={r} servings={servings} factor={factor} onClose={() => setCooking(false)} finishAction={cookButton} />
      )}
    </Modal>
  );
}

/** Parte visual de Receitas. Recebe as operações de dados por `api`. */
export function RecipesView({
  api,
  startWithPanel = false,
  initialOpenId = null,
  initialMode = 'normal',
  autoGenerate = false,
}: {
  api: RecipesApi;
  startWithPanel?: boolean;
  /** Abre o detalhe desta receita ao carregar (ex.: link vindo da tela inicial). */
  initialOpenId?: string | null;
  /** Modo já selecionado no painel (ex.: "expiring" vindo da Despensa). */
  initialMode?: GenerationModeId;
  /** Gera assim que o painel abre (atalho de um clique). */
  autoGenerate?: boolean;
}) {
  const { width } = useWindowDimensions();
  const md = width >= 768;
  const sm = width >= 640;
  const [recipes, setRecipes] = useState<SavedRecipe[] | null>(null);
  const [pantry, setPantry] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RecipeFilter>('Todas');
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [panel, setPanel] = useState(startWithPanel);
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  // Seções de refeição recolhidas (por chave do grupo). Vazio = todas abertas.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggleGroup = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const [usage, setUsage] = useState<{ used: number; limit: number; remaining: number } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const now = new Date();
  const router = useRouter();
  const { notice, show, close } = useNotice();
  const retryRef = useRef<(() => void) | null>(null);
  const [almostSignal, setAlmostSignal] = useState(0);

  const notify = useCallback<Notify>(
    (n, retry) => {
      retryRef.current = retry ?? null;
      show(n);
    },
    [show],
  );

  function handleAction(action: NoticeAction) {
    close();
    switch (action.kind) {
      case 'retry': {
        const retry = retryRef.current;
        if (retry) setTimeout(retry, 0);
        break;
      }
      case 'signOut':
        signOut()
          .catch(() => undefined)
          .finally(() => router.replace('/login'));
        break;
      case 'navigate':
        router.navigate({ pathname: action.href as never, params: action.params as never });
        break;
      case 'enableAlmostMode':
        setPanel(true);
        setAlmostSignal((n) => n + 1);
        break;
      case 'showSaved':
        setOpenId(null);
        setQuery('');
        setFilter('Salvas');
        break;
    }
  }

  const loadUsage = useCallback(async () => {
    const [u, admin] = await Promise.all([api.usage().catch(() => null), api.isAdmin().catch(() => false)]);
    setUsage(u);
    setIsAdmin(admin);
  }, [api]);

  const load = useCallback(async () => {
    loadUsage();
    try {
      const [list, ids] = await Promise.all([api.list(), api.pantryIds().catch(() => new Set<string>())]);
      setRecipes(list);
      setPantry(ids);
      setError(null);
      if (list.length === 0) setPanel(true);
    } catch {
      setRecipes((prev) => prev ?? []);
      setError('Não foi possível carregar suas receitas. Tente de novo.');
    }
  }, [api, loadUsage]);

  // Recarrega ao voltar (ex.: depois de mudar a despensa).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const visible = useMemo(() => visibleRecipes(recipes ?? [], filter, query), [recipes, filter, query]);
  const groups = useMemo(() => groupByMeal(visible), [visible]);
  // No filtro "Feitas", agrupa pelo dia em que a receita foi cozinhada, com o total de macros do dia.
  const byDay = filter === 'Feitas';
  const dayGroups = useMemo(() => (byDay ? groupByCookedDay(visible, now) : []), [byDay, visible, now]);
  const open = recipes?.find((r) => r.id === openId) ?? null;

  function patch(id: string, changes: Partial<SavedRecipe>) {
    setRecipes((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, ...changes } : r)));
  }

  async function toggleFavorite(r: SavedRecipe) {
    const next = !r.is_favorite;
    patch(r.id, { is_favorite: next });
    try {
      await api.setFavorite(r.id, next);
    } catch {
      patch(r.id, { is_favorite: !next });
      setError('Não foi possível salvar a receita. Tente de novo.');
    }
  }

  const empty = recipes !== null && recipes.length === 0;
  const basis = md ? 'basis-[48%] flex-grow min-w-0' : 'w-full';

  return (
    <View className="flex-1 bg-ink">
      <GridBackground maskAt="50% 0%" inner="15%" outer="65%" />
      <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-5xl gap-6 px-5 pb-10 pt-8" keyboardShouldPersistTaps="handled">
        <Rise duration={500} className={md ? 'flex-row items-end justify-between gap-5' : 'gap-5'}>
          <View className="gap-2">
            <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg md:text-4xl ${fontSans}`}>
              Suas receitas
            </Text>
            <Text className={`leading-relaxed text-muted ${fontSans}`}>Criadas pela IA com o que está na sua despensa.</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: panel }}
            onPress={() => setPanel((p) => !p)}
            className="h-12 flex-row items-center justify-center gap-2 rounded-2xl bg-mint px-5 active:opacity-90"
            style={GLOW}
          >
            <SparkIcon color={INK} />
            <Text className={`font-semibold text-ink ${fontSans}`}>Gerar nova receita</Text>
          </Pressable>
        </Rise>

        {panel && (
          <GeneratePanel
            api={api}
            sm={sm}
            initialMode={initialMode}
            autoStart={autoGenerate}
            usage={usage}
            isAdmin={isAdmin}
            onAttempt={loadUsage}
            notify={notify}
            almostSignal={almostSignal}
            onClose={() => setPanel(false)}
            onGenerated={(fresh) => {
              setRecipes((prev) => [...fresh, ...(prev ?? []).filter((r) => !fresh.some((f) => f.id === r.id))]);
              setFilter('Todas');
              setQuery('');
            }}
          />
        )}

        {error && (
          <View accessibilityLiveRegion="polite" className="rounded-2xl border border-danger/40 bg-danger/10 p-3">
            <Text className={`text-sm text-danger ${fontSans}`}>{error}</Text>
          </View>
        )}

        {!empty && (
          <Rise duration={500} delay={50} className="gap-3">
            <View className={`flex-row items-center gap-3 rounded-2xl border bg-surface px-4 ${searchFocused ? 'border-mint/60' : 'border-line'}`}>
              <SearchIcon color={searchFocused ? MINT : MUTED} />
              <TextInput
                accessibilityLabel="Buscar receita ou ingrediente"
                placeholder="Buscar receita ou ingrediente"
                placeholderTextColor="rgba(138,152,144,0.6)"
                value={query}
                onChangeText={setQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                inputMode="search"
                autoCorrect={false}
                className={`h-12 flex-1 text-fg outline-none ${fontSans}`}
              />
              {query !== '' && (
                <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setQuery('')} hitSlop={8}>
                  <XIcon />
                </Pressable>
              )}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" accessibilityLabel="Filtrar receitas">
              {FILTERS.map((f) => {
                const on = f === filter;
                return (
                  <Pressable
                    key={f}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => setFilter(f)}
                    className={`h-9 justify-center rounded-full border px-4 ${on ? 'border-mint bg-mint' : 'border-line bg-surface'}`}
                  >
                    <Text className={`text-sm ${on ? 'font-medium text-ink' : 'text-muted'} ${fontSans}`}>{f}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Rise>
        )}

        <Rise duration={500} delay={100}>
          {recipes === null ? (
            <View className="items-center py-10">
              <ActivityIndicator color={MINT} />
            </View>
          ) : byDay && dayGroups.length > 0 ? (
            <View className="gap-8">
              {dayGroups.map((g) => {
                const isOpen = !collapsed.has(g.key);
                return (
                  <View key={g.key} className="gap-4">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isOpen }}
                      accessibilityLabel={`${g.label}, ${g.recipes.length} ${g.recipes.length === 1 ? 'receita feita' : 'receitas feitas'}, ${g.totals.kcal} kcal`}
                      accessibilityHint={isOpen ? 'Toque para recolher' : 'Toque para expandir'}
                      onPress={() => toggleGroup(g.key)}
                      className="gap-3 rounded-2xl border border-line bg-surface p-4"
                    >
                      <View className="flex-row items-center gap-3">
                        <Text accessibilityRole="header" className={`text-sm font-semibold uppercase tracking-wider text-fg/80 ${fontSans}`}>
                          {g.label}
                        </Text>
                        <View className="h-px flex-1 bg-line" />
                        <Text className={`text-xs text-muted ${fontMono}`}>
                          {g.recipes.length} {g.recipes.length === 1 ? 'receita' : 'receitas'}
                        </Text>
                        <View style={{ transform: [{ rotate: isOpen ? '0deg' : '-90deg' }] }}>
                          <ChevronDownIcon size={18} color="#CFE8DD" />
                        </View>
                      </View>
                      <View className="flex-row flex-wrap gap-x-5 gap-y-1">
                        {(
                          [
                            [g.totals.kcal, 'kcal', ''],
                            [g.totals.protein_g, 'Proteína', 'g'],
                            [g.totals.carbs_g, 'Carbo', 'g'],
                            [g.totals.fat_g, 'Gordura', 'g'],
                          ] as const
                        ).map(([value, label, unit]) => (
                          <View key={label} className="flex-row items-baseline gap-1">
                            <Text className={`text-base font-semibold text-mint ${fontMono}`}>
                              {value}
                              {unit ? <Text className="text-xs text-mint/70">{unit}</Text> : null}
                            </Text>
                            <Text className={`text-xs text-muted ${fontSans}`}>{label}</Text>
                          </View>
                        ))}
                      </View>
                    </Pressable>
                    {isOpen && (
                      <View className="flex-row flex-wrap gap-4" accessibilityLabel={`Receitas feitas · ${g.label}`}>
                        {g.recipes.map((r) => (
                          <RecipeCard
                            key={r.id}
                            r={r}
                            basis={basis}
                            now={now}
                            match={pantryMatch(r, pantry)}
                            onToggleFavorite={() => toggleFavorite(r)}
                            onOpen={() => setOpenId(r.id)}
                          />
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          ) : visible.length > 0 ? (
            <View className="gap-8">
              {groups.map((g) => {
                const groupKey = g.key ?? '_outras';
                const isOpen = !collapsed.has(groupKey);
                return (
                  <View key={groupKey} className="gap-4">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isOpen }}
                      accessibilityLabel={`${g.label}, ${g.recipes.length} ${g.recipes.length === 1 ? 'receita' : 'receitas'}`}
                      accessibilityHint={isOpen ? 'Toque para recolher' : 'Toque para expandir'}
                      onPress={() => toggleGroup(groupKey)}
                      className="flex-row items-center gap-3"
                    >
                      <Text accessibilityRole="header" className={`text-sm font-semibold uppercase tracking-wider text-fg/80 ${fontSans}`}>
                        {g.label}
                      </Text>
                      <View className="h-px flex-1 bg-line" />
                      <Text className={`text-xs text-muted ${fontMono}`}>{g.recipes.length}</Text>
                      <View style={{ transform: [{ rotate: isOpen ? '0deg' : '-90deg' }] }}>
                        <ChevronDownIcon size={18} color="#CFE8DD" />
                      </View>
                    </Pressable>
                    {isOpen && (
                      <View className="flex-row flex-wrap gap-4" accessibilityLabel={`Receitas · ${g.label}`}>
                        {g.recipes.map((r) => (
                          <RecipeCard
                            key={r.id}
                            r={r}
                            basis={basis}
                            now={now}
                            match={pantryMatch(r, pantry)}
                            onToggleFavorite={() => toggleFavorite(r)}
                            onOpen={() => setOpenId(r.id)}
                          />
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          ) : (
            <View className="rounded-2xl border border-dashed border-line p-8">
              <Text className={`text-center text-sm text-muted ${fontSans}`}>
                {empty ? 'Você ainda não gerou receitas. Escolha a refeição acima e toque em Gerar receitas.' : 'Nenhuma receita encontrada.'}
              </Text>
            </View>
          )}
        </Rise>
      </ScrollView>

      {open && (
        <Detail
          r={open}
          api={api}
          notify={notify}
          onClose={() => setOpenId(null)}
          onCooked={(at) => patch(open.id, { cooked_at: at })}
          onRated={(stars, review) => patch(open.id, { rating: stars, review })}
          onSubstituted={(next) => {
            patch(open.id, { ingredients: next.ingredients, macros: next.macros });
            // O item trocado veio da despensa: passa a contar como "na despensa".
            api.pantryIds().then(setPantry).catch(() => undefined);
          }}
        />
      )}
      <NoticeDialog notice={notice} onClose={close} onAction={handleAction} />
    </View>
  );
}
