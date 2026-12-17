import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { startOfLocalDayIso } from '../../src/domain/home';
import { getAiPreferences } from '../../src/services/aiPreferences';
import {
  consumeErrorMessage,
  consumeRecipe,
  type ConsumeSummary,
} from '../../src/services/consumption';
import {
  MEAL_TYPES,
  generateRecipes,
  type GenerateRecipesResult,
  type MealType,
  type Recipe,
} from '../../src/services/recipes';

const DIFFICULTY_LABEL: Record<Recipe['difficulty'], string> = {
  easy: 'Fácil',
  medium: 'Média',
  hard: 'Difícil',
};

export interface RecipeCardProps {
  recipe: Recipe;
  /** Ponto de extensão da tarefa 8.5: renderiza o botão "Fiz essa receita". */
  renderActions?: (recipe: Recipe) => ReactNode;
}

export function RecipeCard({ recipe, renderActions }: RecipeCardProps) {
  const { macros } = recipe;
  // Básicos (água, sal, pimenta, azeite/óleo) não ficam na despensa, mas não contam como faltando.
  const isMissing = (i: Recipe['ingredients'][number]) => !i.in_stock && !i.is_staple;
  const missing = recipe.ingredients.filter(isMissing);
  return (
    <View className="mb-4 rounded-xl border border-gray-200 bg-white p-4">
      <Text className="text-lg font-bold">{recipe.title}</Text>
      <Text className="mt-1 text-sm text-gray-600">
        {recipe.prep_time_minutes} min · {DIFFICULTY_LABEL[recipe.difficulty]}
        {recipe.servings ? ` · ${recipe.servings} ${recipe.servings > 1 ? 'porções' : 'porção'}` : ''}
      </Text>
      <Text className="mt-1 text-sm italic text-gray-600">{recipe.priority_reason}</Text>

      <Text className="mt-3 text-sm font-semibold">
        {macros.kcal} kcal · P {macros.protein_g}g · C {macros.carbs_g}g · G {macros.fat_g}g
        {recipe.servings ? ' (por porção)' : ''}
      </Text>

      <Text className="mt-3 font-semibold">Ingredientes</Text>
      {recipe.ingredients.map((ing, idx) => (
        <Text
          key={`${ing.name}-${idx}`}
          className={isMissing(ing) ? 'font-semibold text-red-600' : 'text-gray-800'}
        >
          • {ing.name} — {ing.quantity} {ing.unit}
          {isMissing(ing) ? ' (faltando)' : ing.is_staple && !ing.in_stock ? ' (básico)' : ''}
        </Text>
      ))}
      {missing.length > 0 && (
        <Text className="mt-2 text-sm text-red-600">
          Faltam {missing.length} item(ns): {missing.map((m) => m.name).join(', ')}
        </Text>
      )}

      <Text className="mt-3 font-semibold">Modo de preparo</Text>
      {recipe.instructions.map((step, idx) => (
        <Text key={idx} className="text-gray-800">
          {idx + 1}. {step}
        </Text>
      ))}

      {renderActions?.(recipe)}
    </View>
  );
}

export function CookedAction({ recipe }: { recipe: Recipe }) {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<ConsumeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onCook() {
    if (!recipe.id) {
      setError(consumeErrorMessage('recipe_not_found'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await consumeRecipe(recipe.id);
      if (res.ok) {
        setSummary(res.summary);
      } else {
        if (res.code === 'already_cooked') {
          // A receita já foi feita: reflete isso na UI sem resumo.
          setSummary({ ...EMPTY_SUMMARY, recipe_id: recipe.id, macros: recipe.macros });
        }
        setError(res.message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (summary) {
    const m = summary.macros;
    return (
      <View className="mt-4 rounded-lg bg-green-100 p-3">
        <Text className="font-semibold text-green-800">✓ Receita feita</Text>
        {summary.pantry_items.length > 0 && (
          <>
            <Text className="mt-2 text-sm text-green-900">
              Consumido: {m.kcal} kcal · P {m.protein_g}g · C {m.carbs_g}g · G {m.fat_g}g
            </Text>
            <Text className="mt-2 text-sm font-semibold text-green-900">Estoque atualizado</Text>
            {summary.pantry_items.map((p) => (
              <Text key={p.id} className="text-sm text-green-900">
                • {p.name}: {p.quantity} {p.unit}
                {p.quantity <= 0 ? ' (acabou)' : ''}
              </Text>
            ))}
          </>
        )}
        {error && <Text className="mt-2 text-sm text-red-700">{error}</Text>}
      </View>
    );
  }

  return (
    <View className="mt-4">
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onCook}
        className="items-center rounded-lg bg-green-600 py-3"
      >
        <Text className="font-semibold text-white">Fiz essa receita</Text>
      </Pressable>
      {busy && <ActivityIndicator className="mt-2" />}
      {error && <Text className="mt-2 text-sm text-red-700">{error}</Text>}
    </View>
  );
}

const EMPTY_SUMMARY: ConsumeSummary = {
  recipe_id: '',
  cooked_at: '',
  macros: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  pantry_items: [],
};

function resultMessage(result: GenerateRecipesResult): string | null {
  if (!result.ok) {
    if (result.code === 'invalid_llm_output') {
      return 'A IA retornou uma resposta inválida. Tente novamente.';
    }
    if (result.code === 'llm_unavailable') {
      return 'A IA está indisponível no momento. Tente novamente em instantes.';
    }
    if (result.code === 'unauthorized') {
      return 'Sessão expirada. Entre novamente.';
    }
    return 'Não foi possível gerar receitas. Tente novamente.';
  }
  if (result.reason === 'empty_pantry') {
    return 'Sua despensa está vazia. Cadastre itens na despensa para gerar receitas.';
  }
  if (result.recipes.length === 0) {
    return 'Nenhuma receita aceita com seus itens e restrições. Ative o Modo Quase ou cadastre mais itens.';
  }
  return null;
}

export interface RecipesScreenProps {
  /** Ponto de extensão da tarefa 8.5 (botão "Fiz essa receita"). */
  renderRecipeActions?: (recipe: Recipe) => ReactNode;
}

export default function RecipesScreen({ renderRecipeActions }: RecipesScreenProps = {}) {
  const [mealType, setMealType] = useState<MealType>('almoço');
  const [almostMode, setAlmostMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GenerateRecipesResult | null>(null);

  // "Usar só o que tenho na despensa" desligado em Configurar IA: abre com o Modo Quase ligado.
  useEffect(() => {
    getAiPreferences()
      .then((p) => setAlmostMode(!p.only_pantry))
      .catch(() => {});
  }, []);

  async function onGenerate() {
    setLoading(true);
    setResult(null);
    try {
      setResult(
        await generateRecipes({ meal_type: mealType, almost_mode: almostMode, day_start: startOfLocalDayIso(new Date()) }),
      );
    } finally {
      setLoading(false);
    }
  }

  const message = result ? resultMessage(result) : null;
  const isError = result !== null && !result.ok;

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-4">
      <Text className="mb-2 text-xl font-bold">Gerar receitas</Text>

      <Text className="mb-1 font-semibold">Refeição</Text>
      <View className="flex-row flex-wrap">
        {MEAL_TYPES.map((m) => (
          <Pressable
            key={m}
            accessibilityRole="button"
            accessibilityState={{ selected: m === mealType }}
            onPress={() => setMealType(m)}
            className={`mb-2 mr-2 rounded-full px-3 py-2 ${
              m === mealType ? 'bg-green-600' : 'bg-gray-200'
            }`}
          >
            <Text className={m === mealType ? 'text-white' : 'text-gray-800'}>{m}</Text>
          </Pressable>
        ))}
      </View>

      <View className="my-3 flex-row items-center justify-between">
        <View className="flex-1 pr-3">
          <Text className="font-semibold">Modo Quase</Text>
          <Text className="text-sm text-gray-600">
            Permite receitas com até 20% dos ingredientes faltando.
          </Text>
        </View>
        <Switch value={almostMode} onValueChange={setAlmostMode} />
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={onGenerate}
        className="mb-4 items-center rounded-lg bg-green-600 py-3"
      >
        <Text className="font-semibold text-white">Gerar receitas</Text>
      </Pressable>

      {loading && <ActivityIndicator />}

      {message && (
        <View className={`mb-4 rounded-lg p-3 ${isError ? 'bg-red-100' : 'bg-yellow-100'}`}>
          <Text className={isError ? 'text-red-800' : 'text-yellow-900'}>{message}</Text>
          {isError && (
            <Pressable onPress={onGenerate} className="mt-2">
              <Text className="font-semibold underline">Tentar novamente</Text>
            </Pressable>
          )}
        </View>
      )}

      {result?.ok &&
        result.recipes.map((recipe, idx) => (
          <RecipeCard
            key={recipe.id ?? `${recipe.title}-${idx}`}
            recipe={recipe}
            renderActions={renderRecipeActions ?? ((r) => <CookedAction recipe={r} />)}
          />
        ))}
    </ScrollView>
  );
}
