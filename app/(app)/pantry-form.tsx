import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SUPPORTED_UNITS, validatePantryInput, type Unit } from '../../src/domain';
import {
  createPantryItem,
  getPantryItem,
  updatePantryItem,
} from '../../src/services/pantry';

export default function PantryFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<Unit>('g');
  const [expiresAt, setExpiresAt] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    getPantryItem(id).then((result) => {
      if (!result.ok) {
        setErrors(result.errors);
        return;
      }
      const item = result.value;
      setName(item.name);
      setQuantity(String(item.quantity));
      setUnit(item.unit);
      setExpiresAt(item.expires_at ?? '');
    });
  }, [id]);

  async function submit() {
    const trimmedQty = quantity.trim().replace(',', '.');
    const input = {
      name,
      quantity: trimmedQty === '' ? NaN : Number(trimmedQty),
      unit,
      expires_at: expiresAt.trim() === '' ? null : expiresAt.trim(),
    };
    const check = validatePantryInput(input);
    if (!check.ok) {
      setErrors(check.errors);
      return;
    }
    setSaving(true);
    const result = id ? await updatePantryItem(id, input) : await createPantryItem(input);
    setSaving(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors([]);
    router.back();
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="px-4 pt-12 pb-8">
      <Text className="mb-4 text-xl font-bold">{id ? 'Editar item' : 'Novo item'}</Text>

      <Text className="mb-1">Nome</Text>
      <TextInput
        className="mb-3 rounded-lg border border-gray-300 px-3 py-2"
        value={name}
        onChangeText={setName}
        placeholder="Ex.: Arroz"
      />

      <Text className="mb-1">Quantidade</Text>
      <TextInput
        className="mb-3 rounded-lg border border-gray-300 px-3 py-2"
        value={quantity}
        onChangeText={setQuantity}
        keyboardType="decimal-pad"
        placeholder="0"
      />

      <Text className="mb-1">Unidade</Text>
      <View className="mb-3 flex-row flex-wrap gap-2">
        {SUPPORTED_UNITS.map((u) => (
          <Pressable
            key={u}
            onPress={() => setUnit(u)}
            className={`rounded-lg border px-3 py-2 ${
              unit === u ? 'border-blue-600 bg-blue-100' : 'border-gray-300'
            }`}
          >
            <Text>{u}</Text>
          </Pressable>
        ))}
      </View>

      <Text className="mb-1">Validade (AAAA-MM-DD, opcional)</Text>
      <TextInput
        className="mb-3 rounded-lg border border-gray-300 px-3 py-2"
        value={expiresAt}
        onChangeText={setExpiresAt}
        placeholder="2025-12-31"
        autoCapitalize="none"
      />

      {errors.map((e) => (
        <Text key={e} className="mb-1 text-red-600">
          {e}
        </Text>
      ))}

      <Pressable
        className="mt-3 items-center rounded-lg bg-blue-600 px-4 py-3"
        onPress={submit}
        disabled={saving}
      >
        <Text className="text-white">{saving ? 'Salvando...' : 'Salvar'}</Text>
      </Pressable>
      <Pressable className="mt-2 items-center px-4 py-3" onPress={() => router.back()}>
        <Text>Cancelar</Text>
      </Pressable>
    </ScrollView>
  );
}
