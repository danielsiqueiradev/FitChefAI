import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { GOALS, type Goal } from '../../src/domain';
import { getProfile, saveProfile } from '../../src/services/profile';

const GOAL_LABELS: Record<Goal, string> = {
  cutting: 'Cutting',
  bulking: 'Bulking',
  maintenance: 'Manutenção',
};

const MACRO_FIELDS = [
  ['daily_kcal_target', 'Calorias diárias (kcal)'],
  ['protein_target_g', 'Proteína (g)'],
  ['carbs_target_g', 'Carboidratos (g)'],
  ['fat_target_g', 'Gorduras (g)'],
] as const;

type MacroKey = (typeof MACRO_FIELDS)[number][0];

export default function ProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [goal, setGoal] = useState<Goal>('maintenance');
  const [macros, setMacros] = useState<Record<MacroKey, string>>({
    daily_kcal_target: '',
    protein_target_g: '',
    carbs_target_g: '',
    fat_target_g: '',
  });
  const [restrictions, setRestrictions] = useState<string[]>([]);
  const [newRestriction, setNewRestriction] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getProfile()
      .then((p) => {
        if (!p) return;
        setGoal(p.goal);
        setMacros({
          daily_kcal_target: String(p.daily_kcal_target),
          protein_target_g: String(p.protein_target_g),
          carbs_target_g: String(p.carbs_target_g),
          fat_target_g: String(p.fat_target_g),
        });
        setRestrictions(p.restrictions);
      })
      .catch((e: Error) => setErrors([e.message]))
      .finally(() => setLoading(false));
  }, []);

  function addRestriction() {
    const r = newRestriction.trim();
    if (r && !restrictions.includes(r)) setRestrictions([...restrictions, r]);
    setNewRestriction('');
  }

  async function onSave() {
    setSaved(false);
    setErrors([]);
    setSaving(true);
    // Strings vazias viram NaN para que validateProfileInput as rejeite.
    const toNumber = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')));
    const result = await saveProfile({
      goal,
      daily_kcal_target: toNumber(macros.daily_kcal_target),
      protein_target_g: toNumber(macros.protein_target_g),
      carbs_target_g: toNumber(macros.carbs_target_g),
      fat_target_g: toNumber(macros.fat_target_g),
      restrictions,
    });
    setSaving(false);
    if (result.ok) setSaved(true);
    else setErrors(result.errors);
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-4 gap-4">
      <Text className="text-xl font-bold">Perfil nutricional</Text>

      <View className="gap-2">
        <Text className="font-semibold">Objetivo</Text>
        <View className="flex-row gap-2">
          {GOALS.map((g) => (
            <Pressable
              key={g}
              accessibilityRole="button"
              onPress={() => setGoal(g)}
              className={`rounded-lg border px-3 py-2 ${
                goal === g ? 'border-green-600 bg-green-600' : 'border-gray-300 bg-white'
              }`}
            >
              <Text className={goal === g ? 'text-white' : 'text-gray-800'}>{GOAL_LABELS[g]}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View className="gap-3">
        <Text className="font-semibold">Metas diárias</Text>
        {MACRO_FIELDS.map(([key, label]) => (
          <View key={key} className="gap-1">
            <Text className="text-sm text-gray-600">{label}</Text>
            <TextInput
              className="rounded-lg border border-gray-300 px-3 py-2"
              keyboardType="numeric"
              value={macros[key]}
              onChangeText={(t) => setMacros({ ...macros, [key]: t })}
            />
          </View>
        ))}
      </View>

      <View className="gap-2">
        <Text className="font-semibold">Restrições alimentares</Text>
        <View className="flex-row flex-wrap gap-2">
          {restrictions.map((r) => (
            <Pressable
              key={r}
              accessibilityLabel={`Remover ${r}`}
              onPress={() => setRestrictions(restrictions.filter((x) => x !== r))}
              className="rounded-full bg-gray-200 px-3 py-1"
            >
              <Text>{r} ✕</Text>
            </Pressable>
          ))}
        </View>
        <View className="flex-row gap-2">
          <TextInput
            className="flex-1 rounded-lg border border-gray-300 px-3 py-2"
            placeholder="Ex.: lactose, glúten"
            value={newRestriction}
            onChangeText={setNewRestriction}
            onSubmitEditing={addRestriction}
          />
          <Pressable className="justify-center rounded-lg bg-gray-200 px-4" onPress={addRestriction}>
            <Text>Adicionar</Text>
          </Pressable>
        </View>
      </View>

      {errors.map((e) => (
        <Text key={e} className="text-red-600">
          {e}
        </Text>
      ))}
      {saved && <Text className="text-green-700">Perfil salvo.</Text>}

      <Pressable
        className="items-center rounded-lg bg-green-600 py-3"
        disabled={saving}
        onPress={onSave}
      >
        <Text className="font-semibold text-white">{saving ? 'Salvando...' : 'Salvar'}</Text>
      </Pressable>
    </ScrollView>
  );
}
