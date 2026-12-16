import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isCurrentUserAdmin } from '../services/admin';

type TopBarProps = {
  title: string;
  canGoBack: boolean;
  onBack: () => void;
};

/** Barra superior: Voltar, título da tela e atalho para o Início. */
export function TopBar({ title, canGoBack, onBack }: TopBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const isHome = pathname === '/';

  function back() {
    // Sem histórico (ex.: página recarregada no navegador), volta para o Início.
    if (canGoBack) onBack();
    else router.replace('/');
  }

  return (
    <View
      className="flex-row items-center border-b border-gray-200 bg-white px-2 pb-2"
      style={{ paddingTop: insets.top + 8 }}
    >
      <View className="w-24 items-start">
        {!isHome && (
          <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={back} className="rounded-lg px-2 py-1">
            <Text className="text-base text-green-700">‹ Voltar</Text>
          </Pressable>
        )}
      </View>
      <Text numberOfLines={1} className="flex-1 text-center text-lg font-bold">
        {title}
      </Text>
      <View className="w-24 items-end">
        {!isHome && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ir para o início"
            onPress={() => router.navigate('/')}
            className="rounded-lg px-2 py-1"
          >
            <Text className="text-base text-green-700">⌂ Início</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

type NavItem = { href: Href; label: string; icon: string; match: (path: string) => boolean };

const ITEMS: NavItem[] = [
  { href: '/', label: 'Início', icon: '⌂', match: (p) => p === '/' },
  { href: '/pantry', label: 'Despensa', icon: '🥫', match: (p) => p.startsWith('/pantry') },
  { href: '/recipes', label: 'Receitas', icon: '🍳', match: (p) => p.startsWith('/recipes') },
  { href: '/profile', label: 'Perfil', icon: '👤', match: (p) => p.startsWith('/profile') },
];

const ADMIN_ITEM: NavItem = { href: '/admin-ai', label: 'IA', icon: '⚙', match: (p) => p.startsWith('/admin-ai') };

/** Menu inferior fixo com as seções principais. O item da tela atual fica destacado. */
export function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    isCurrentUserAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
  }, []);

  const items = isAdmin ? [...ITEMS, ADMIN_ITEM] : ITEMS;

  return (
    <View
      accessibilityRole="tablist"
      className="flex-row border-t border-gray-200 bg-white"
      style={{ paddingBottom: Math.max(insets.bottom, 6) }}
    >
      {items.map((item) => {
        const active = item.match(pathname);
        return (
          <Pressable
            key={item.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}
            onPress={() => !active && router.navigate(item.href)}
            className="flex-1 items-center pt-2"
          >
            <Text className={`text-lg ${active ? 'opacity-100' : 'opacity-50'}`}>{item.icon}</Text>
            <Text className={`text-xs ${active ? 'font-semibold text-green-700' : 'text-gray-500'}`}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
