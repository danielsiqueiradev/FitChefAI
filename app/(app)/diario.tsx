import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { ChevronDownIcon } from '../../src/components/icons';
import { GridBackground, Rise } from '../../src/components/motion';
import { RecipeCard } from '../../src/components/RecipeCard';
import { startOfLocalDayIso } from '../../src/domain/home';
import { groupByCookedDay, pantryMatch, sumMacros, type SavedRecipe } from '../../src/domain/recipes-view';
import { activePantryIds, deleteRecipe, listRecipes, setFavorite } from '../../src/services/recipes';
import { fontMono, fontSans } from '../../src/theme/fonts';

const MINT = '#34E5A0';

type Totals = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };

/** Linha de totais de macros (kcal, proteína, carbo, gordura) em mint. */
function TotalsRow({ totals }: { totals: Totals }) {
  const cells = [
    [totals.kcal, 'kcal', ''],
    [totals.protein_g, 'Proteína', 'g'],
    [totals.carbs_g, 'Carbo', 'g'],
    [totals.fat_g, 'Gordura', 'g'],
  ] as const;
  return (
    <View className="flex-row flex-wrap gap-x-5 gap-y-1">
      {cells.map(([value, label, unit]) => (
        <View key={label} className="flex-row items-baseline gap-1">
          <Text className={`text-base font-semibold text-mint ${fontMono}`}>
            {value}
            {unit ? <Text className="text-xs text-mint/70">{unit}</Text> : null}
          </Text>
          <Text className={`text-xs text-muted ${fontSans}`}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Diário: receitas feitas, agrupadas por dia, com o total de macros consumidos em cada um. */
export default function DiarioScreen() {
  const { width } = useWindowDimensions();
  const md = width >= 768;
  const router = useRouter();
  const [recipes, setRecipes] = useState<SavedRecipe[] | null>(null);
  const [pantry, setPantry] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const now = new Date();

  const toggleGroup = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const load = useCallback(async () => {
    try {
      const [list, ids] = await Promise.all([listRecipes(), activePantryIds().catch(() => new Set<string>())]);
      setRecipes(list);
      setPantry(ids);
      setError(null);
    } catch {
      setRecipes((prev) => prev ?? []);
      setError('Não foi possível carregar seu diário. Tente de novo.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const cooked = useMemo(() => (recipes ?? []).filter((r) => r.cooked_at != null), [recipes]);
  const days = useMemo(() => groupByCookedDay(cooked, now), [cooked, now]);
  const today = useMemo(() => {
    const start = new Date(startOfLocalDayIso(now)).getTime();
    const list = cooked.filter((r) => new Date(r.cooked_at as string).getTime() >= start);
    return list.length > 0 ? sumMacros(list) : null;
  }, [cooked, now]);

  async function toggleFavorite(r: SavedRecipe) {
    const next = !r.is_favorite;
    const patch = (fav: boolean) => setRecipes((prev) => (prev ?? []).map((x) => (x.id === r.id ? { ...x, is_favorite: fav } : x)));
    patch(next);
    try {
      await setFavorite(r.id, next);
    } catch {
      patch(!next);
      setError('Não foi possível salvar a receita. Tente de novo.');
    }
  }

  async function removeRecipe(r: SavedRecipe) {
    const prev = recipes;
    setRecipes((cur) => (cur ?? []).filter((x) => x.id !== r.id));
    try {
      await deleteRecipe(r.id);
    } catch {
      setRecipes(prev);
      setError('Não foi possível excluir a receita. Tente de novo.');
    }
  }

  const basis = md ? 'basis-[48%] flex-grow min-w-0' : 'w-full';

  return (
    <View className="flex-1 bg-ink">
      <GridBackground maskAt="50% 0%" inner="15%" outer="65%" />
      <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-5xl gap-6 px-5 pb-10 pt-8">
        <Rise duration={500} className="gap-3">
          <View className="gap-2">
            <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg md:text-4xl ${fontSans}`}>
              Diário
            </Text>
            <Text className={`leading-relaxed text-muted ${fontSans}`}>Seu consumo por dia</Text>
          </View>
          {today && (
            <View accessibilityLabel="Total de hoje" className="gap-2 rounded-2xl border border-mint/30 bg-mint-soft p-4">
              <Text className={`text-xs font-semibold uppercase tracking-wider text-fg/80 ${fontSans}`}>Hoje</Text>
              <TotalsRow totals={today} />
            </View>
          )}
        </Rise>

        {error && (
          <View accessibilityLiveRegion="polite" className="rounded-2xl border border-danger/40 bg-danger/10 p-3">
            <Text className={`text-sm text-danger ${fontSans}`}>{error}</Text>
          </View>
        )}

        <Rise duration={500} delay={100}>
          {recipes === null ? (
            <View className="items-center py-10">
              <ActivityIndicator color={MINT} />
            </View>
          ) : days.length > 0 ? (
            <View className="gap-8">
              {days.map((g) => {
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
                      <TotalsRow totals={g.totals} />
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
                            onOpen={() => router.navigate({ pathname: '/recipes', params: { open: r.id } })}
                            onDelete={() => removeRecipe(r)}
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
                Você ainda não marcou nenhuma receita como feita. Cozinhe uma receita para acompanhar seu consumo por dia.
              </Text>
            </View>
          )}
        </Rise>
      </ScrollView>
    </View>
  );
}
