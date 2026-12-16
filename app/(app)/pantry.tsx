import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { isNearExpiry, type PantryItem } from '../../src/domain';
import { deletePantryItem, listActivePantry } from '../../src/services/pantry';

export default function PantryScreen() {
  const [items, setItems] = useState<PantryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await listActivePantry();
    if (result.ok) {
      setItems(result.value);
      setError(null);
    } else {
      setError(result.errors.join('\n'));
    }
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function remove(id: string) {
    const result = await deletePantryItem(id);
    if (!result.ok) {
      setError(result.errors.join('\n'));
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator />
      </View>
    );
  }

  const today = new Date();

  return (
    <View className="flex-1 bg-white px-4 pt-12">
      <View className="mb-4 flex-row items-center justify-between">
        <Link href="/" className="text-blue-600">
          Início
        </Link>
        <Text className="text-xl font-bold">Despensa</Text>
        <Link href="/pantry-form" className="text-blue-600">
          Adicionar
        </Link>
      </View>
      {error && <Text className="mb-2 text-red-600">{error}</Text>}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text className="mt-8 text-center text-gray-500">Despensa vazia.</Text>}
        renderItem={({ item }) => {
          const near = isNearExpiry(item.expires_at, today);
          return (
            <View
              testID={`pantry-item-${item.id}`}
              className={`mb-2 rounded-lg border p-3 ${
                near ? 'border-orange-400 bg-orange-100' : 'border-gray-200 bg-white'
              }`}
            >
              <Text className="font-semibold">{item.name}</Text>
              <Text className="text-gray-700">
                {item.quantity} {item.unit}
                {item.expires_at ? ` · vence em ${item.expires_at}` : ''}
              </Text>
              {near && <Text className="text-orange-700">Próximo do vencimento</Text>}
              <View className="mt-2 flex-row gap-4">
                <Link
                  href={{ pathname: '/pantry-form', params: { id: item.id } }}
                  className="text-blue-600"
                >
                  Editar
                </Link>
                <Pressable onPress={() => remove(item.id)}>
                  <Text className="text-red-600">Remover</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}
