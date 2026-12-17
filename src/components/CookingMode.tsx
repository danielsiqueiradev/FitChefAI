import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { extractTimerSeconds, formatTimer, scaleQuantity } from '../domain/cooking';
import { ingredientAmount, type SavedRecipe } from '../domain/recipes-view';
import { fontMono, fontSans } from '../theme/fonts';
import { CheckIcon, ChevronLeftIcon, XIcon } from './icons';

const INK = '#070B09';
const MUTED = '#8A9890';

/** Mantém a tela acesa enquanto o componente está montado (mãos sujas, sem tocar no celular). */
function KeepAwake() {
  useKeepAwake('fitchef-cooking');
  return null;
}

function StepTimer({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const endAt = useRef<number | null>(null);

  useEffect(() => {
    setLeft(seconds);
    setRunning(false);
    setDone(false);
    endAt.current = null;
  }, [seconds]);

  useEffect(() => {
    if (!running) return;
    // Conta pelo relógio, não por ticks, para não atrasar se o app ficar lento.
    const id = setInterval(() => {
      const ms = (endAt.current ?? Date.now()) - Date.now();
      const s = Math.max(0, Math.ceil(ms / 1000));
      setLeft(s);
      if (s === 0) {
        setRunning(false);
        setDone(true);
        if (Platform.OS !== 'web') Vibration.vibrate([0, 600, 300, 600, 300, 600]);
      }
    }, 250);
    return () => clearInterval(id);
  }, [running]);

  function toggle() {
    if (done) {
      setLeft(seconds);
      setDone(false);
      return;
    }
    if (running) {
      setRunning(false);
      endAt.current = null;
    } else {
      endAt.current = Date.now() + left * 1000;
      setRunning(true);
    }
  }

  return (
    <View
      accessibilityLiveRegion="polite"
      className={`items-center gap-3 rounded-3xl border p-5 ${done ? 'border-mint bg-mint-soft' : 'border-line bg-surface'}`}
    >
      <Text className={`text-xs font-semibold uppercase tracking-wider ${done ? 'text-mint' : 'text-muted'} ${fontSans}`}>
        {done ? 'Tempo esgotado' : 'Timer do passo'}
      </Text>
      <Text accessibilityLabel={`${Math.floor(left / 60)} minutos e ${left % 60} segundos`} className={`text-5xl font-semibold text-fg ${fontMono}`}>
        {formatTimer(left)}
      </Text>
      <View className="flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={toggle}
          className={`h-12 min-w-[140px] items-center justify-center rounded-2xl px-5 ${running ? 'border border-mint/40' : 'bg-mint'}`}
        >
          <Text className={`font-semibold ${running ? 'text-mint' : 'text-ink'} ${fontSans}`}>
            {done ? 'Reiniciar' : running ? 'Pausar' : left < seconds ? 'Continuar' : 'Iniciar timer'}
          </Text>
        </Pressable>
        {!running && left < seconds && !done && (
          <Pressable accessibilityRole="button" onPress={() => setLeft(seconds)} className="h-12 items-center justify-center rounded-2xl border border-line px-4">
            <Text className={`text-muted ${fontSans}`}>Zerar</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/**
 * Modo Cozinha: um passo por tela, letras grandes, timer quando o passo cita um tempo
 * e tela sempre acesa. Termina com o botão de dar baixa no estoque.
 */
export function CookingMode({
  recipe,
  servings,
  factor,
  onClose,
  finishAction,
}: {
  recipe: SavedRecipe;
  servings: number;
  factor: number;
  onClose: () => void;
  /** Renderizado na última tela (ex.: botão "Fiz essa receita"). */
  finishAction: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const steps = recipe.instructions;
  // 0 = separar ingredientes; 1..n = passos; n+1 = pronto.
  const [page, setPage] = useState(0);
  const last = steps.length + 1;
  const step = page >= 1 && page <= steps.length ? steps[page - 1] : null;
  const timer = step ? extractTimerSeconds(step) : null;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeepAwake />
      <View className="flex-1 bg-ink" style={{ paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12) }}>
        <View className="mx-auto w-full max-w-3xl flex-row items-center justify-between gap-3 px-5 py-3">
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className={`text-xs text-muted ${fontMono}`}>
              {page === 0 ? 'Separe os ingredientes' : page === last ? 'Pronto' : `Passo ${page} de ${steps.length}`} · {servings}{' '}
              {servings > 1 ? 'porções' : 'porção'}
            </Text>
            <Text numberOfLines={1} className={`font-semibold text-fg ${fontSans}`}>
              {recipe.title}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sair do modo cozinha"
            onPress={onClose}
            className="h-11 w-11 items-center justify-center rounded-xl border border-line"
          >
            <XIcon size={18} />
          </Pressable>
        </View>

        <View className="mx-auto h-1 w-full max-w-3xl flex-row gap-1 px-5" accessibilityElementsHidden importantForAccessibility="no">
          {Array.from({ length: last + 1 }).map((_, i) => (
            <View key={i} className={`h-1 flex-1 rounded-full ${i <= page ? 'bg-mint' : 'bg-line'}`} />
          ))}
        </View>

        <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-3xl flex-grow justify-center gap-6 px-5 py-8">
          {page === 0 && (
            <View className="gap-3">
              <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg ${fontSans}`}>
                Separe tudo antes de começar
              </Text>
              {recipe.ingredients.map((i, idx) => (
                <View key={`${i.name}-${idx}`} className="flex-row items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4">
                  <Text className={`min-w-0 flex-1 text-xl text-fg ${fontSans}`}>{i.name}</Text>
                  <Text className={`text-lg text-mint ${fontMono}`}>
                    {ingredientAmount({ quantity: scaleQuantity(i.quantity, factor), unit: i.unit })}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {step && (
            <View className="gap-6">
              <View className="h-14 w-14 items-center justify-center rounded-2xl bg-mint">
                <Text className={`text-2xl font-semibold text-ink ${fontMono}`}>{page}</Text>
              </View>
              <Text accessibilityRole="header" className={`text-3xl leading-snug text-fg md:text-4xl ${fontSans}`}>
                {step}
              </Text>
              {timer !== null && <StepTimer key={page} seconds={timer} />}
            </View>
          )}

          {page === last && (
            <View className="gap-6">
              <View className="h-14 w-14 items-center justify-center rounded-2xl bg-mint">
                <CheckIcon size={28} color={INK} />
              </View>
              <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg ${fontSans}`}>
                Tudo pronto. Bom apetite!
              </Text>
              <Text className={`text-lg leading-relaxed text-muted ${fontSans}`}>
                Marque como feita para descontar os ingredientes da despensa e somar os macros ao seu dia.
              </Text>
              {finishAction}
            </View>
          )}
        </ScrollView>

        <View className="mx-auto w-full max-w-3xl flex-row gap-3 px-5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Passo anterior"
            disabled={page === 0}
            onPress={() => setPage((p) => Math.max(0, p - 1))}
            className={`h-16 flex-1 flex-row items-center justify-center gap-2 rounded-2xl border border-line ${page === 0 ? 'opacity-40' : ''}`}
          >
            <ChevronLeftIcon size={22} color={MUTED} />
            <Text className={`text-lg text-fg ${fontSans}`}>Voltar</Text>
          </Pressable>
          {page < last && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={page === steps.length ? 'Concluir' : 'Próximo passo'}
              onPress={() => setPage((p) => Math.min(last, p + 1))}
              className="h-16 flex-[2] flex-row items-center justify-center gap-2 rounded-2xl bg-mint"
            >
              <Text className={`text-lg font-semibold text-ink ${fontSans}`}>
                {page === 0 ? 'Começar' : page === steps.length ? 'Concluir' : 'Próximo'}
              </Text>
              <View style={{ transform: [{ rotate: '180deg' }] }}>
                <ChevronLeftIcon size={22} color={INK} />
              </View>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}
