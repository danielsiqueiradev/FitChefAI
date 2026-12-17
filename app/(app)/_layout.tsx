import { Stack } from 'expo-router';
import { View } from 'react-native';
import { BottomNav, TopBar } from '../../src/components/AppNav';

const TITLES: Record<string, string> = {
  index: 'FitChef AI',
  pantry: 'Despensa',
  recipes: 'Receitas',
  diario: 'Diário',
  profile: 'Perfil',
  'ai-settings': 'Configurar IA',
  shopping: 'Lista de compras',
  'admin-ai': 'Chave da IA',
  'import-nfce': 'Importar nota',
};

/** Área logada: barra superior (Voltar / Início) em todas as telas e menu inferior fixo. */
export default function AppLayout() {
  return (
    <View className="flex-1 bg-white">
      <Stack
        screenOptions={({ route }) => ({
          title: TITLES[route.name] ?? 'FitChef AI',
          // A tela inicial tem cabeçalho próprio (logo, Sair e avatar).
          headerShown: route.name !== 'index',
          header: ({ navigation, options }) => (
            <TopBar
              title={typeof options.title === 'string' ? options.title : 'FitChef AI'}
              canGoBack={navigation.canGoBack()}
              onBack={() => navigation.goBack()}
            />
          ),
        })}
      />
      <BottomNav />
    </View>
  );
}
