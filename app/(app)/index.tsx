import { Link, useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  avatarInitial,
  formatInt,
  formatLongDate,
  greeting,
  progressPercent,
  relativeDay,
  remaining,
} from '../../src/domain/home';
import { BookIcon, ChefHatIcon, LogOutIcon, PantryIcon, SlidersIcon, SparkIcon, UserIcon } from '../../src/components/icons';
import { GLOW, GridBackground, Rise } from '../../src/components/motion';
import { signOut } from '../../src/services/auth';
import { getHomeIdentity, getHomeStats, type HomeData, type HomeIdentity, type HomeStats } from '../../src/services/home';
import { fontMono, fontSans } from '../../src/theme/fonts';

const INK = '#070B09';
const MINT = '#34E5A0';
const MUTED = '#8A9890';

function Header({ initial, avatarUrl }: { initial: string; avatarUrl?: string | null }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View className="border-b border-line bg-ink/90" style={{ paddingTop: insets.top }}>
      <View className="mx-auto h-16 w-full max-w-5xl flex-row items-center justify-between px-5">
        <View className="flex-row items-center gap-2.5" accessibilityLabel="FitChef AI">
          <View className="h-9 w-9 items-center justify-center rounded-xl bg-mint">
            <ChefHatIcon size={18} color={INK} />
          </View>
          <Text className={`font-semibold tracking-tight text-fg ${fontSans}`}>
            FitChef <Text className="text-mint">AI</Text>
          </Text>
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            onPress={() => signOut()}
            className="h-9 flex-row items-center gap-2 rounded-xl border border-line px-3 hover:border-fg/20"
          >
            <LogOutIcon color={MUTED} />
            <Text className={`text-sm text-muted ${fontSans}`}>Sair</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abrir perfil"
            onPress={() => router.navigate('/profile')}
            className="h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-mint-soft"
          >
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} className="h-9 w-9" resizeMode="cover" accessibilityLabel="Foto de perfil" />
            ) : (
              <Text className={`text-sm font-semibold text-mint ${fontSans}`}>{initial}</Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

type MacroTone = 'primary' | 'accent' | 'plain';

function MacroBadge({
  label,
  consumed,
  target,
  unit,
  tone,
  basis,
}: {
  label: string;
  consumed: number;
  target: number | null;
  unit: string;
  tone: MacroTone;
  basis: string;
}) {
  const pct = target ? progressPercent(consumed, target) : 0;
  const box =
    tone === 'primary' ? 'bg-mint' : tone === 'accent' ? 'border border-mint/40 bg-mint-soft' : 'border border-line bg-surface';
  const labelColor = tone === 'primary' ? 'text-ink/70' : tone === 'accent' ? 'text-mint' : 'text-muted';
  const valueColor = tone === 'primary' ? 'text-ink' : 'text-fg';
  const suffixColor = tone === 'primary' ? 'text-ink/60' : 'text-muted';
  const track = tone === 'primary' ? 'bg-ink/15' : 'bg-line';
  const bar = tone === 'primary' ? 'bg-ink' : tone === 'accent' ? 'bg-mint' : 'bg-fg/70';
  const suffix = target ? `/ ${formatInt(target)}${unit}` : unit ? unit : '';

  return (
    <View
      className={`${basis} gap-3 rounded-2xl p-4 ${box}`}
      accessibilityLabel={`${label}: ${formatInt(consumed)}${unit}${target ? ` de ${formatInt(target)}${unit}` : ''}`}
    >
      <Text className={`text-xs font-semibold uppercase tracking-wider ${labelColor} ${fontSans}`}>{label}</Text>
      <View className="gap-2">
        <Text className={`text-2xl font-semibold ${valueColor} ${fontMono}`}>
          {formatInt(consumed)}
          {suffix ? <Text className={`text-sm ${suffixColor}`}>{` ${suffix}`}</Text> : null}
        </Text>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: pct }}
          className={`h-1 overflow-hidden rounded-full ${track}`}
        >
          <View className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
        </View>
      </View>
    </View>
  );
}

function QuickCard({ href, icon, title, subtitle, basis }: { href: Href; icon: ReactNode; title: string; subtitle: string; basis: string }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title}: ${subtitle}`}
      onPress={() => router.navigate(href)}
      className={`${basis} gap-6 rounded-2xl border border-line bg-surface p-4 hover:border-mint/40`}
    >
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-mint-soft">{icon}</View>
      <View className="gap-0.5">
        <Text className={`font-medium text-fg ${fontSans}`}>{title}</Text>
        <Text className={`text-xs text-muted ${fontSans}`}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}

function Summary({ data }: { data: HomeData }) {
  const p = data.profile;
  if (!p || (p.daily_kcal_target <= 0 && p.protein_target_g <= 0)) {
    return (
      <Text className={`leading-relaxed text-muted ${fontSans}`}>
        Defina suas metas no{' '}
        <Link href="/profile" className="text-mint">
          Perfil
        </Link>{' '}
        para acompanhar os macros do dia.
      </Text>
    );
  }
  const kcal = remaining(data.consumedToday.kcal, p.daily_kcal_target);
  const protein = remaining(data.consumedToday.protein_g, p.protein_target_g);
  if (kcal === 0 && protein === 0) {
    return <Text className={`leading-relaxed text-muted ${fontSans}`}>Você bateu as metas de calorias e proteína de hoje.</Text>;
  }
  return (
    <Text className={`leading-relaxed text-muted ${fontSans}`}>
      Faltam{' '}
      {kcal > 0 && <Text className="text-fg">{formatInt(kcal)} kcal</Text>}
      {kcal > 0 && protein > 0 && ' e '}
      {protein > 0 && <Text className="text-mint">{formatInt(protein)}g de proteína</Text>} para bater a meta de hoje.
    </Text>
  );
}

const EMPTY_STATS: HomeStats = {
  consumedToday: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  pantryCount: 0,
  nearExpiryCount: 0,
  recipesCount: 0,
  lastRecipe: null,
};

export default function Home() {
  const [identity, setIdentity] = useState<HomeIdentity | null>(null);
  const [stats, setStats] = useState<HomeStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = new Date();

  // Recarrega ao voltar para a tela (ex.: depois de "Fiz essa receita").
  // A identidade aparece na hora; as contagens chegam depois, sem travar a tela.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError(null);
      getHomeIdentity()
        .then((d) => active && setIdentity(d))
        .catch(() => active && setError('Não foi possível carregar seus dados. Puxe para atualizar ou tente de novo.'));
      getHomeStats(now)
        .then((s) => active && setStats(s))
        .catch(() => {
          // As contagens são secundárias: se falharem, a tela ainda abre com zeros.
          if (active) setStats(EMPTY_STATS);
        });
      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  // Só esperamos a identidade (rápida) para desenhar. As contagens entram como placeholder.
  if (!identity) {
    return (
      <View className="flex-1 bg-ink">
        <Header initial={avatarInitial(null, null)} />
        <View className="flex-1 items-center justify-center gap-3 px-6">
          {error ? (
            <Text className={`text-center text-red-300 ${fontSans}`}>{error}</Text>
          ) : (
            <ActivityIndicator color={MINT} />
          )}
        </View>
      </View>
    );
  }

  const data: HomeData = { ...identity, ...(stats ?? EMPTY_STATS) };
  return <HomeView data={data} now={now} error={error} statsLoading={stats === null} />;
}

/** Parte visual da tela inicial: recebe os dados prontos e não faz consultas. */
export function HomeView({ data, now, error, statsLoading = false }: { data: HomeData; now: Date; error?: string | null; statsLoading?: boolean }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const md = width >= 768;
  const initial = avatarInitial(data.name, data.email);
  const p = data.profile;
  const hasTargets = !!p && p.daily_kcal_target > 0;
  const c = data.consumedToday;
  const macroBasis = md ? 'min-w-0 flex-1' : 'basis-[46%] flex-grow';
  const quick = [
    {
      href: '/pantry' as Href,
      icon: <PantryIcon />,
      title: 'Despensa',
      subtitle: statsLoading
        ? '…'
        : data.pantryCount === 0
          ? 'Vazia'
          : `${data.pantryCount} ${data.pantryCount === 1 ? 'item' : 'itens'}${
              data.nearExpiryCount > 0 ? ` · ${data.nearExpiryCount} vencendo` : ''
            }`,
    },
    {
      href: '/recipes' as Href,
      icon: <BookIcon />,
      title: 'Receitas',
      subtitle: statsLoading ? '…' : data.recipesCount === 0 ? 'Nenhuma ainda' : `${data.recipesCount} ${data.recipesCount === 1 ? 'gerada' : 'geradas'}`,
    },
    { href: '/profile' as Href, icon: <UserIcon />, title: 'Perfil', subtitle: 'Metas e restrições' },
    { href: '/ai-settings' as Href, icon: <SlidersIcon />, title: 'Configurar IA', subtitle: 'Modelo, estilo e porções' },
  ];
  const quickBasis = md ? 'min-w-0 flex-1' : 'basis-[46%] flex-grow';
  const last = data.lastRecipe;

  return (
    <View className="flex-1 bg-ink">
      <GridBackground maskAt="50% 0%" inner="15%" outer="65%" />
      <Header initial={initial} avatarUrl={data.avatarUrl} />
      <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-5xl gap-6 px-5 pb-10 pt-8">
        {error && <Text className={`text-sm text-red-300 ${fontSans}`}>{error}</Text>}

        <Rise duration={600} className="gap-2">
          <Text className={`text-xs uppercase tracking-widest text-muted ${fontMono}`}>{formatLongDate(now)}</Text>
          <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg md:text-4xl ${fontSans}`}>
            {greeting(now)}
            {data.name ? `, ${data.name}` : ''}.
          </Text>
          <Summary data={data} />
        </Rise>

        <Rise duration={600} delay={50}>
          <View className="rounded-3xl border border-line bg-surface p-5 md:p-6">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <Text accessibilityRole="header" className={`text-sm font-medium text-fg/80 ${fontSans}`}>
                  Macros de hoje
                </Text>
                {statsLoading && <ActivityIndicator size="small" color={MUTED} />}
              </View>
              <Text className={`text-xs text-muted ${fontMono}`}>
                {hasTargets ? `Meta: ${formatInt(p!.daily_kcal_target)} kcal` : 'Sem meta definida'}
              </Text>
            </View>
            <View className="mt-4 flex-row flex-wrap gap-3">
              <MacroBadge label="Kcal" consumed={c.kcal} target={hasTargets ? p!.daily_kcal_target : null} unit="" tone="primary" basis={macroBasis} />
              <MacroBadge label="Proteína" consumed={c.protein_g} target={p?.protein_target_g || null} unit="g" tone="accent" basis={macroBasis} />
              <MacroBadge label="Carbo" consumed={c.carbs_g} target={p?.carbs_target_g || null} unit="g" tone="plain" basis={macroBasis} />
              <MacroBadge label="Gordura" consumed={c.fat_g} target={p?.fat_target_g || null} unit="g" tone="plain" basis={macroBasis} />
            </View>
          </View>
        </Rise>

        <Rise duration={600} delay={100}>
          <View className={`gap-4 rounded-3xl border border-mint/30 bg-mint-soft p-5 md:p-6 ${md ? 'flex-row items-center justify-between' : ''}`}>
            <View className={`gap-1 ${md ? 'flex-1' : ''}`}>
              <Text className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>Gerar receita com o que você tem</Text>
              {data.pantryCount > 0 ? (
                <Text className={`text-sm leading-relaxed text-muted ${fontSans}`}>
                  A IA usa os{' '}
                  <Text className="text-fg">
                    {data.pantryCount} {data.pantryCount === 1 ? 'item' : 'itens'}
                  </Text>{' '}
                  da sua despensa e considera suas metas de macros.
                </Text>
              ) : (
                <Text className={`text-sm leading-relaxed text-muted ${fontSans}`}>
                  Sua despensa está vazia. Cadastre alguns itens para a IA criar receitas.
                </Text>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                data.pantryCount > 0
                  ? router.navigate({ pathname: '/recipes', params: { generate: '1' } })
                  : router.navigate({ pathname: '/pantry', params: { add: '1' } })
              }
              className="h-12 flex-row items-center justify-center gap-2 rounded-2xl bg-mint px-5 active:opacity-90"
              style={GLOW}
            >
              <SparkIcon color={INK} />
              <Text className={`font-semibold text-ink ${fontSans}`}>{data.pantryCount > 0 ? 'Gerar receita' : 'Cadastrar itens'}</Text>
            </Pressable>
          </View>
        </Rise>

        <Rise duration={600} delay={150} className="gap-3">
          <Text accessibilityRole="header" className={`text-sm font-medium text-fg/80 ${fontSans}`}>
            Acesso rápido
          </Text>
          <View className="flex-row flex-wrap gap-3">
            {quick.map((q) => (
              <QuickCard key={q.title} {...q} basis={quickBasis} />
            ))}
          </View>
        </Rise>

        <Rise duration={600} delay={200} className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text accessibilityRole="header" className={`text-sm font-medium text-fg/80 ${fontSans}`}>
              Última receita gerada
            </Text>
            <Link href="/recipes" className={`text-sm text-muted hover:text-mint ${fontSans}`}>
              Ver todas
            </Link>
          </View>
          {last ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`Ver receita: ${last.title}`}
              disabled={!last.id}
              onPress={() => last.id && router.navigate({ pathname: '/recipes', params: { open: last.id } })}
              className={`gap-4 rounded-2xl border border-line bg-surface p-4 hover:border-mint/40 md:p-5 ${md ? 'flex-row items-center justify-between' : ''}`}
            >
              <View className={`gap-1 ${md ? 'flex-1' : ''}`}>
                <Text className={`font-semibold tracking-tight text-fg ${fontSans}`}>{last.title}</Text>
                <Text className={`text-xs text-muted ${fontMono}`}>
                  {[last.prep_time_minutes ? `${last.prep_time_minutes} min` : null, relativeDay(last.created_at, now)]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <View className="flex-row flex-wrap gap-2" accessibilityLabel="Macros da receita">
                <Chip tone="primary">{`${formatInt(last.macros.kcal)} kcal`}</Chip>
                <Chip tone="accent">{`P ${formatInt(last.macros.protein_g)}g`}</Chip>
                <Chip tone="plain">{`C ${formatInt(last.macros.carbs_g)}g`}</Chip>
                <Chip tone="plain">{`G ${formatInt(last.macros.fat_g)}g`}</Chip>
              </View>
            </Pressable>
          ) : (
            <View className="rounded-2xl border border-dashed border-line p-4">
              <Text className={`text-sm text-muted ${fontSans}`}>Nenhuma receita gerada ainda.</Text>
            </View>
          )}
        </Rise>
      </ScrollView>
    </View>
  );
}

function Chip({ tone, children }: { tone: MacroTone; children: string }) {
  const box =
    tone === 'primary' ? 'bg-mint' : tone === 'accent' ? 'border border-mint/40 bg-mint-soft' : 'border border-line';
  const text = tone === 'primary' ? 'font-semibold text-ink' : tone === 'accent' ? 'font-semibold text-mint' : 'text-fg/80';
  return (
    <View className={`rounded-lg px-2.5 py-1 ${box}`}>
      <Text className={`text-xs ${text} ${fontMono}`}>{children}</Text>
    </View>
  );
}
