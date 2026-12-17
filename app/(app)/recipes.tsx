import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { relativeDay, startOfLocalDayIso } from '../../src/domain/home';
import {
  FILTERS,
  ingredientAmount,
  pantryMatch,
  recipeMeta,
  recipeTags,
  visibleRecipes,
  type RecipeFilter,
  type SavedRecipe,
} from '../../src/domain/recipes-view';
import { ArrowRightIcon, BookmarkIcon, CheckIcon, SearchIcon, SparkIcon, XIcon } from '../../src/components/icons';
import { GLOW, GridBackground, Rise } from '../../src/components/motion';
import { getAiPreferences } from '../../src/services/aiPreferences';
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
  listRecipes,
  setFavorite,
  type GenerateRecipesParams,
  type GenerateRecipesResult,
  type MealType,
} from '../../src/services/recipes';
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
  consume(id: string): Promise<ConsumeResult>;
  startWithAlmostMode(): Promise<boolean>;
}

const supabaseApi: RecipesApi = {
  list: () => listRecipes(),
  pantryIds: activePantryIds,
  setFavorite,
  generate: generateRecipes,
  consume: consumeRecipe,
  startWithAlmostMode: () => getAiPreferences().then((p) => !p.only_pantry),
};

export default function RecipesScreen() {
  const { open, generate } = useLocalSearchParams<{ open?: string; generate?: string }>();
  return <RecipesView api={supabaseApi} initialOpenId={open ?? null} startWithPanel={generate === '1'} />;
}

function generateMessage(
  result: GenerateRecipesResult,
  craving: string | null,
  almostMode: boolean,
): { tone: 'error' | 'warn' | 'ok'; text: string } | null {
  if (result.ok && !result.reason && result.recipes.length === 0 && craving) {
    return {
      tone: 'warn',
      text: almostMode
        ? `Não deu para fazer ${craving} com o que você tem, nem faltando só um item. Tente outro desejo ou cadastre mais itens.`
        : `Não deu para fazer ${craving} só com o que você tem. Ative o Modo Quase para a IA sugerir o que comprar.`,
    };
  }
  if (!result.ok) {
    if (result.code === 'invalid_llm_output') return { tone: 'error', text: 'A IA retornou uma resposta inválida. Tente novamente.' };
    if (result.code === 'llm_unavailable') return { tone: 'error', text: 'A IA está indisponível no momento. Tente novamente em instantes.' };
    if (result.code === 'unauthorized') return { tone: 'error', text: 'Sessão expirada. Entre novamente.' };
    return { tone: 'error', text: 'Não foi possível gerar receitas. Tente novamente.' };
  }
  if (result.reason === 'empty_pantry') return { tone: 'warn', text: 'Sua despensa está vazia. Cadastre itens para gerar receitas.' };
  if (result.recipes.length === 0) {
    return { tone: 'warn', text: 'Nenhuma receita passou nas suas restrições e no seu estoque. Ative o Modo Quase ou cadastre mais itens.' };
  }
  const n = result.recipes.length;
  return { tone: 'ok', text: `${n} ${n === 1 ? 'receita nova adicionada' : 'receitas novas adicionadas'} à sua lista.` };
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

function GeneratePanel({
  api,
  sm,
  onGenerated,
  onClose,
}: {
  api: RecipesApi;
  sm: boolean;
  onGenerated: (recipes: SavedRecipe[]) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [mealType, setMealType] = useState<MealType>('almoço');
  const [almostMode, setAlmostMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GenerateRecipesResult | null>(null);
  // Modo sugestão: null = sem desejo; 'other' = texto livre.
  const [cravingId, setCravingId] = useState<CravingId | 'other' | null>(null);
  const [customCraving, setCustomCraving] = useState('');
  // O que foi pedido na última geração (para a mensagem não mudar se o usuário trocar a seleção depois).
  const [sentCraving, setSentCraving] = useState<string | null>(null);
  const [sentAlmost, setSentAlmost] = useState(false);

  // "Usar só o que tenho na despensa" desligado em Configurar IA: abre com o Modo Quase ligado.
  useEffect(() => {
    api.startWithAlmostMode().then(setAlmostMode).catch(() => {});
  }, [api]);

  async function generate() {
    setBusy(true);
    setResult(null);
    setSentCraving(cravingName);
    setSentAlmost(almostMode);
    let r: GenerateRecipesResult;
    try {
      r = await api.generate({
        meal_type: mealType,
        almost_mode: almostMode,
        day_start: startOfLocalDayIso(new Date()),
        craving_id: cravingId && cravingId !== 'other' ? cravingId : null,
        craving_text: cravingId === 'other' && cravingText ? cravingText : null,
      });
    } catch {
      r = { ok: false, code: 'unknown', message: '' };
    }
    setBusy(false);
    setResult(r);
    if (r.ok && r.recipes.length > 0) {
      const now = new Date().toISOString();
      onGenerated(
        r.recipes
          .filter((x) => x.id)
          .map((x) => ({
            id: x.id!,
            title: x.title,
            meal_type: mealType,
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
  const msg = result ? generateMessage(result, sentCraving, sentAlmost) : null;

  return (
    <View accessibilityLabel="Gerar nova receita" className="gap-4 rounded-3xl border border-mint/30 bg-mint-soft p-4 md:p-5">
      <View className="flex-row items-center justify-between">
        <Text className={`font-semibold text-fg ${fontSans}`}>Nova receita</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={onClose} hitSlop={8} className="rounded-lg p-1">
          <XIcon />
        </Pressable>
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

      {msg && (
        <View
          accessibilityLiveRegion="polite"
          className={`gap-2 rounded-2xl border p-3 ${
            msg.tone === 'error' ? 'border-danger/40 bg-danger/10' : msg.tone === 'warn' ? 'border-warn/40 bg-warn-soft' : 'border-mint/30 bg-ink/40'
          }`}
        >
          <Text className={`text-sm ${msg.tone === 'error' ? 'text-danger' : msg.tone === 'warn' ? 'text-warn' : 'text-mint'} ${fontSans}`}>
            {msg.text}
          </Text>
          {result && result.ok && result.reason === 'empty_pantry' && (
            <Pressable accessibilityRole="link" onPress={() => router.navigate({ pathname: '/pantry', params: { add: '1' } })}>
              <Text className={`text-sm font-semibold text-fg underline ${fontSans}`}>Cadastrar itens</Text>
            </Pressable>
          )}
        </View>
      )}

      <View className={sm ? 'flex-row justify-end' : ''}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={generate}
          className="h-12 flex-row items-center justify-center gap-2 rounded-xl bg-mint px-5 active:opacity-90"
        >
          {busy ? <ActivityIndicator color={INK} /> : <SparkIcon color={INK} />}
          <Text className={`font-semibold text-ink ${fontSans}`}>{busy ? 'A IA está cozinhando…' : msg?.tone === 'error' ? 'Tentar novamente' : 'Gerar receitas'}</Text>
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

function CookButton({ r, api, onCooked }: { r: SavedRecipe; api: RecipesApi; onCooked: (cookedAt: string) => void }) {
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
    const res = await api.consume(r.id).catch(
      (): ConsumeResult => ({ ok: false, code: 'unknown', message: 'Não foi possível registrar a receita. Tente novamente.' }),
    );
    setBusy(false);
    setResult(res);
    if (res.ok) onCooked(res.summary.cooked_at || new Date().toISOString());
    else if (res.code === 'already_cooked') onCooked(new Date().toISOString());
  }

  return (
    <View className="gap-2">
      {result && !result.ok && (
        <Text accessibilityLiveRegion="polite" className={`text-sm text-danger ${fontSans}`}>
          {result.message}
        </Text>
      )}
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
        <Text className={`font-semibold text-ink ${fontSans}`}>{busy ? 'Registrando…' : 'Fiz essa receita'}</Text>
      </Pressable>
    </View>
  );
}

function Detail({
  r,
  api,
  onClose,
  onCooked,
}: {
  r: SavedRecipe;
  api: RecipesApi;
  onClose: () => void;
  onCooked: (cookedAt: string) => void;
}) {
  const isMissing = (i: SavedRecipe['ingredients'][number]) => !i.in_stock && !i.is_staple;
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
              <Text className={`text-xs text-muted ${fontMono}`}>{[recipeMeta(r), 'valores por porção'].filter(Boolean).join(' · ')}</Text>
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

            {r.priority_reason ? (
              <Text className={`text-sm italic leading-relaxed text-muted ${fontSans}`}>{r.priority_reason}</Text>
            ) : null}

            <View className="gap-3">
              <Text accessibilityRole="header" className={`text-sm font-medium text-fg/80 ${fontSans}`}>
                Ingredientes
              </Text>
              {r.ingredients.map((i, idx) => (
                <View
                  key={`${i.name}-${idx}`}
                  className={`flex-row items-center gap-3 rounded-xl border px-4 py-3 ${isMissing(i) ? 'border-warn/40 bg-warn-soft' : 'border-line bg-surface'}`}
                >
                  <View className={`h-1.5 w-1.5 rounded-full ${isMissing(i) ? 'bg-warn' : 'bg-mint'}`} />
                  <Text className={`min-w-0 flex-1 text-sm text-fg ${fontSans}`}>
                    {i.name}
                    {isMissing(i) ? <Text className="text-warn"> · comprar</Text> : i.is_staple ? <Text className="text-muted"> · básico</Text> : null}
                  </Text>
                  <Text className={`text-xs text-muted ${fontMono}`}>{ingredientAmount(i)}</Text>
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

            <CookButton r={r} api={api} onCooked={onCooked} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Parte visual de Receitas. Recebe as operações de dados por `api`. */
export function RecipesView({
  api,
  startWithPanel = false,
  initialOpenId = null,
}: {
  api: RecipesApi;
  startWithPanel?: boolean;
  /** Abre o detalhe desta receita ao carregar (ex.: link vindo da tela inicial). */
  initialOpenId?: string | null;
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
  const now = new Date();

  const load = useCallback(async () => {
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
  }, [api]);

  // Recarrega ao voltar (ex.: depois de mudar a despensa).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const visible = useMemo(() => visibleRecipes(recipes ?? [], filter, query), [recipes, filter, query]);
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
          ) : visible.length > 0 ? (
            <View className="flex-row flex-wrap gap-4" accessibilityLabel="Receitas">
              {visible.map((r) => (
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
          ) : (
            <View className="rounded-2xl border border-dashed border-line p-8">
              <Text className={`text-center text-sm text-muted ${fontSans}`}>
                {empty ? 'Você ainda não gerou receitas. Escolha a refeição acima e toque em Gerar receitas.' : 'Nenhuma receita encontrada.'}
              </Text>
            </View>
          )}
        </Rise>
      </ScrollView>

      {open && <Detail r={open} api={api} onClose={() => setOpenId(null)} onCooked={(at) => patch(open.id, { cooked_at: at })} />}
    </View>
  );
}
