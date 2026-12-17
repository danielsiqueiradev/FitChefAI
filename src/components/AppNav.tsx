import { usePathname, useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fontSans } from '../theme/fonts';
import { BookIcon, CalendarIcon, ChevronLeftIcon, HomeIcon, PantryIcon, SparkIcon, UserIcon } from './icons';

type TopBarProps = {
  title: string;
  canGoBack: boolean;
  onBack: () => void;
};

/** Telas que já usam o tema escuro dos novos designs. As demais continuam claras. */
const DARK_PATHS = ['/', '/pantry', '/profile', '/ai-settings', '/admin-ai', '/recipes', '/diario', '/shopping'];
export const isDarkPath = (pathname: string) => DARK_PATHS.includes(pathname);

/** Barra superior: Voltar, título da tela e atalho para o Início. */
export function TopBar({ title, canGoBack, onBack }: TopBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const isHome = pathname === '/';
  const dark = isDarkPath(pathname);

  function back() {
    // Sem histórico (ex.: página recarregada no navegador), volta para o Início.
    if (canGoBack) onBack();
    else router.replace('/');
  }

  return (
    <View
      className={`border-b ${dark ? 'border-line bg-ink' : 'border-gray-200 bg-white'}`}
      style={{ paddingTop: insets.top }}
    >
      <View className="mx-auto h-16 w-full max-w-5xl flex-row items-center px-5">
        <View className="flex-1 items-start">
          {!isHome && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              onPress={back}
              hitSlop={8}
              className="flex-row items-center gap-1.5 rounded-lg py-1"
            >
              <ChevronLeftIcon color={dark ? MUTED : '#15803D'} />
              <Text className={`text-sm ${dark ? 'text-muted hover:text-fg' : 'text-green-700'} ${fontSans}`}>Voltar</Text>
            </Pressable>
          )}
        </View>
        <Text numberOfLines={1} className={`font-semibold tracking-tight ${dark ? 'text-fg' : 'text-lg text-gray-900'} ${fontSans}`}>
          {title}
        </Text>
        <View className="flex-1 items-end">
          {!isHome && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ir para o início"
              onPress={() => router.navigate('/')}
              className={`h-9 w-9 items-center justify-center rounded-xl border ${dark ? 'border-line' : 'border-gray-200'}`}
            >
              <HomeIcon size={18} color={dark ? MUTED : '#15803D'} />
            </Pressable>
          )}
        </View>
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
  {
    href: '/pantry',
    label: 'Despensa',
    Icon: ({ color }) => <PantryIcon color={color} />,
    // A lista de compras faz parte da Despensa.
    match: (p) => p.startsWith('/pantry') || p.startsWith('/shopping'),
  },
  { href: '/recipes', label: 'Receitas', Icon: ({ color }) => <BookIcon color={color} />, match: (p) => p.startsWith('/recipes') },
  { href: '/diario', label: 'Diário', Icon: ({ color }) => <CalendarIcon color={color} />, match: (p) => p.startsWith('/diario') },
  { href: '/profile', label: 'Perfil', Icon: ({ color }) => <UserIcon color={color} />, match: (p) => p.startsWith('/profile') },
];

const AI_ITEM: NavItem = {
  href: '/ai-settings',
  label: 'IA',
  Icon: ({ color }) => <SparkIcon size={20} strokeWidth={2} color={color} />,
  match: (p) => p.startsWith('/ai-settings') || p.startsWith('/admin-ai'),
};

const MINT = '#34E5A0';
const MUTED = '#8A9890';

/** Menu inferior fixo com as seções principais. O item da tela atual fica destacado. */
export function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  // "IA" é para todos: preferências pessoais. A chave do Gemini fica numa subtela só do admin.
  const items = [...ITEMS, AI_ITEM];
  // Fora da home as telas ainda são claras; a faixa atrás da pílula acompanha o fundo.
  const behind = isDarkPath(pathname) ? 'bg-ink' : 'bg-white';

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
