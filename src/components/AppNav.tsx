import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isCurrentUserAdmin } from '../services/admin';
import { fontSans } from '../theme/fonts';
import { BookIcon, HomeIcon, PantryIcon, SparkIcon, UserIcon } from './icons';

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

type NavItem = {
  href: Href;
  label: string;
  Icon: (p: { color: string }) => ReactNode;
  match: (path: string) => boolean;
};

const ITEMS: NavItem[] = [
  { href: '/', label: 'Início', Icon: ({ color }) => <HomeIcon color={color} />, match: (p) => p === '/' },
  { href: '/pantry', label: 'Despensa', Icon: ({ color }) => <PantryIcon color={color} />, match: (p) => p.startsWith('/pantry') },
  { href: '/recipes', label: 'Receitas', Icon: ({ color }) => <BookIcon color={color} />, match: (p) => p.startsWith('/recipes') },
  { href: '/profile', label: 'Perfil', Icon: ({ color }) => <UserIcon color={color} />, match: (p) => p.startsWith('/profile') },
];

const ADMIN_ITEM: NavItem = {
  href: '/admin-ai',
  label: 'IA',
  Icon: ({ color }) => <SparkIcon size={20} strokeWidth={2} color={color} />,
  match: (p) => p.startsWith('/admin-ai'),
};

const MINT = '#34E5A0';
const MUTED = '#8A9890';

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
  // Fora da home as telas ainda são claras; a faixa atrás da pílula acompanha o fundo.
  const behind = pathname === '/' ? 'bg-ink' : 'bg-white';

  return (
    <View className={`px-4 pt-2 ${behind}`} style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <View
        accessibilityRole="tablist"
        accessibilityLabel="Navegação principal"
        className="mx-auto w-full max-w-md flex-row items-center rounded-2xl border border-line bg-ink/95 p-1.5"
      >
        {items.map((item) => {
          const active = item.match(pathname);
          const color = active ? MINT : MUTED;
          return (
            <Pressable
              key={item.label}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
              onPress={() => !active && router.navigate(item.href)}
              className={`flex-1 items-center gap-1 rounded-xl py-2 ${active ? 'bg-mint-soft' : ''}`}
            >
              <item.Icon color={color} />
              <Text className={`text-[11px] font-medium ${active ? 'text-mint' : 'text-muted'} ${fontSans}`}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
