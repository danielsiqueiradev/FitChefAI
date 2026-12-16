import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { isCurrentUserAdmin } from '../../src/services/admin';
import { signOut } from '../../src/services/auth';

export default function Home() {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    isCurrentUserAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
  }, []);

  return (
    <View className="flex-1 items-center justify-center bg-white">
      <Text className="text-xl font-bold">FitChef AI</Text>
      <Link href="/pantry" className="mt-6 text-blue-600">
        Despensa
      </Link>
      <Link href="/recipes" className="mt-6 text-blue-600">
        Receitas
      </Link>
      <Link href="/profile" className="mt-6 text-blue-600">
        Perfil
      </Link>
      {isAdmin && (
        <Link href="/admin-ai" className="mt-6 text-blue-600">
          Configurar IA
        </Link>
      )}
      <Pressable className="mt-6 rounded-lg bg-gray-200 px-4 py-2" onPress={() => signOut()}>
        <Text>Sair</Text>
      </Pressable>
    </View>
  );
}
