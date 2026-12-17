import { Link, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import type { AuthResult } from '../services/auth';
import { fontMono, fontSans } from '../theme/fonts';
import { ArrowRightIcon, ChefHatIcon, EyeIcon, EyeOffIcon, LockIcon, MailIcon } from './icons';

const MINT = '#34E5A0';
const MUTED = '#8A9890';
const INK = '#070B09';
const IS_WEB = Platform.OS === 'web';

/**
 * Estilos CSS que só existem na web (animação por keyframes, gradientes, máscara).
 * O react-native-web os repassa ao navegador; no celular não são usados.
 */
const web = (style: Record<string, unknown>) => style as unknown as ViewStyle;

const RISE_KEYFRAMES = [
  { from: { opacity: 0, transform: 'translateY(12px)' }, to: { opacity: 1, transform: 'none' } },
];
const SCAN_KEYFRAMES = [
  {
    '0%': { transform: 'translateY(0px)', opacity: 0 },
    '10%': { opacity: 1 },
    '50%': { transform: 'translateY(150px)' },
    '90%': { opacity: 1 },
    '100%': { transform: 'translateY(0px)', opacity: 0 },
  },
];

type Props = {
  heading: string;
  subtitle: string;
  submitLabel: string;
  busyLabel: string;
  onSubmit: (email: string, password: string) => Promise<AuthResult>;
  altText: string;
  altHref: Href;
  altLabel: string;
  confirmPassword?: boolean;
};

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => setReduce(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/** Entrada suave de baixo para cima (equivalente à classe .rise do design). */
function Rise({ delay = 0, className, children }: { delay?: number; className?: string; children: ReactNode }) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(IS_WEB ? 1 : 0)).current;
  useEffect(() => {
    if (IS_WEB) return;
    if (reduce) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, {
      toValue: 1,
      duration: 700,
      delay,
      easing: Easing.bezier(0.2, 0.7, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [reduce, delay, progress]);

  if (IS_WEB) {
    // Na web a animação é CSS: o conteúdo nunca depende de JavaScript para ficar visível.
    return (
      <View
        className={className}
        style={
          reduce
            ? undefined
            : web({
                animationKeyframes: RISE_KEYFRAMES,
                animationDuration: '700ms',
                animationDelay: `${delay}ms`,
                animationTimingFunction: 'cubic-bezier(.2,.7,.2,1)',
                animationFillMode: 'both',
              })
        }
      >
        {children}
      </View>
    );
  }
  return (
    <Animated.View
      className={className}
      style={{
        opacity: progress,
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

type FieldProps = {
  label: string;
  icon: (color: string) => ReactNode;
  labelRight?: ReactNode;
  trailing?: ReactNode;
} & Pick<
  TextInputProps,
  'value' | 'onChangeText' | 'placeholder' | 'secureTextEntry' | 'autoComplete' | 'keyboardType' | 'returnKeyType' | 'onSubmitEditing' | 'inputMode'
>;

function Field({ label, icon, labelRight, trailing, ...input }: FieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>{label}</Text>
        {labelRight}
      </View>
      <View
        className={`flex-row items-center gap-3 rounded-2xl border px-4 ${
          focused ? 'border-mint/60 bg-mint-soft' : 'border-line bg-surface'
        }`}
      >
        {icon(focused ? MINT : MUTED)}
        <TextInput
          accessibilityLabel={label}
          className={`h-14 flex-1 text-base text-fg outline-none ${fontSans}`}
          placeholderTextColor="rgba(138,152,144,0.6)"
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...input}
        />
        {trailing}
      </View>
    </View>
  );
}

function PasswordField(props: Omit<FieldProps, 'icon' | 'trailing' | 'secureTextEntry'>) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      {...props}
      icon={(c) => <LockIcon color={c} />}
      secureTextEntry={!visible}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Ocultar senha' : 'Mostrar senha'}
          accessibilityState={{ selected: visible }}
          onPress={() => setVisible((v) => !v)}
          className="rounded-lg p-1.5"
          hitSlop={8}
        >
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </Pressable>
      }
    />
  );
}

/** Card de exemplo: receita gerada pela IA, com macros e meta do dia. Ilustrativo. */
function ShowcaseCard({ columns }: { columns: 2 | 4 }) {
  const reduce = useReduceMotion();
  const scan = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce || IS_WEB) return;
    const loop = Animated.loop(
      Animated.timing(scan, { toValue: 1, duration: 3200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, scan]);

  const ingredients = ['Peito de frango', 'Quinoa', 'Abacate', 'Espinafre'];
  const macros = [
    { label: 'Kcal', value: '520', unit: '', style: 'primary' },
    { label: 'Proteína', value: '48', unit: 'g', style: 'accent' },
    { label: 'Carbo', value: '42', unit: 'g', style: 'plain' },
    { label: 'Gordura', value: '16', unit: 'g', style: 'plain' },
  ] as const;

  return (
    <View
      accessibilityLabel="Exemplo de receita gerada pela IA"
      className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6 md:p-8"
    >
      {!reduce && IS_WEB && (
        <View
          pointerEvents="none"
          className="absolute inset-x-0 top-20 h-px"
          style={web({
            backgroundImage: `linear-gradient(90deg, transparent, ${MINT}, transparent)`,
            animationKeyframes: SCAN_KEYFRAMES,
            animationDuration: '3200ms',
            animationTimingFunction: 'ease-in-out',
            animationIterationCount: 'infinite',
          })}
        />
      )}
      {!reduce && !IS_WEB && (
        <Animated.View
          pointerEvents="none"
          className="absolute inset-x-0 top-20 h-px bg-mint"
          style={{
            opacity: scan.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 0.8, 0.8, 0] }),
            transform: [{ translateY: scan.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 150, 0] }) }],
          }}
        />
      )}

      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row items-center gap-2 rounded-full border border-mint/30 bg-mint-soft px-3 py-1">
          <View className="h-1.5 w-1.5 rounded-full bg-mint" />
          <Text className={`text-xs font-medium text-mint ${fontSans}`}>Gerado da sua despensa</Text>
        </View>
        <Text className={`text-xs text-muted ${fontMono}`}>1 porção · 20 min</Text>
      </View>

      <View className="mt-6 gap-2">
        <Text className={`text-2xl font-semibold tracking-tight text-fg ${fontSans}`}>Bowl de frango, quinoa e abacate</Text>
        <Text className={`text-sm leading-relaxed text-muted ${fontSans}`}>Alto em proteína, ideal para pós-treino.</Text>
      </View>

      <View className="mt-5 flex-row flex-wrap gap-2" accessibilityLabel="Ingredientes detectados">
        {ingredients.map((i) => (
          <View key={i} className="rounded-lg border border-line px-2.5 py-1">
            <Text className={`text-xs text-fg/80 ${fontSans}`}>{i}</Text>
          </View>
        ))}
        <View className="rounded-lg border border-dashed border-line px-2.5 py-1">
          <Text className={`text-xs text-muted ${fontSans}`}>+3</Text>
        </View>
      </View>

      <View className="mt-7 flex-row flex-wrap gap-3">
        {macros.map((m) => (
          <View
            key={m.label}
            className={`${columns === 4 ? 'min-w-0 flex-1' : 'basis-[46%] flex-grow'} gap-1 rounded-2xl p-4 ${
              m.style === 'primary'
                ? 'bg-mint'
                : m.style === 'accent'
                  ? 'border border-mint/40 bg-mint-soft'
                  : 'border border-line bg-surface'
            }`}
          >
            <Text
              className={`text-xs font-semibold uppercase tracking-wider ${fontSans} ${
                m.style === 'primary' ? 'text-ink/70' : m.style === 'accent' ? 'text-mint' : 'text-muted'
              }`}
            >
              {m.label}
            </Text>
            <Text className={`text-2xl font-semibold ${fontMono} ${m.style === 'primary' ? 'text-ink' : 'text-fg'}`}>
              {m.value}
              {m.unit ? <Text className="text-sm text-muted">{`\u200A${m.unit}`}</Text> : null}
            </Text>
          </View>
        ))}
      </View>

      <View className="mt-6 gap-2">
        <View className="flex-row items-center justify-between">
          <Text className={`text-xs text-muted ${fontSans}`}>Meta de proteína do dia</Text>
          <Text className={`text-xs text-fg ${fontMono}`}>48 / 160g</Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Meta de proteína"
          accessibilityValue={{ min: 0, max: 100, now: 30 }}
          className="h-1.5 overflow-hidden rounded-full bg-line"
        >
          <View className="h-full w-[30%] rounded-full bg-mint" />
        </View>
      </View>
    </View>
  );
}

export function AuthForm({
  heading,
  subtitle,
  submitLabel,
  busyLabel,
  onSubmit,
  altText,
  altHref,
  altLabel,
  confirmPassword = false,
}: Props) {
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit() {
    if (busy) return;
    if (!email.trim() || !password) {
      setError('Informe e-mail e senha.');
      return;
    }
    if (confirmPassword && password !== confirm) {
      setError('As senhas não coincidem.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    let result: AuthResult;
    try {
      result = await onSubmit(email, password);
    } catch {
      result = { error: 'Não foi possível conectar. Verifique sua internet e tente de novo.' };
    }
    setBusy(false);
    if (result && 'error' in result) setError(result.error);
    if (result && 'notice' in result) {
      setNotice(result.notice);
      setPassword('');
      setConfirm('');
    }
  }

  return (
    <ScrollView className="flex-1 bg-ink" contentContainerClassName="flex-grow" keyboardShouldPersistTaps="handled">
      {/* Grade de fundo com máscara radial, como no design. Só na web; no celular o fundo é liso. */}
      {IS_WEB && (
        <View
          pointerEvents="none"
          className="absolute inset-0"
          style={web({
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
            maskImage: 'radial-gradient(ellipse at 70% 30%, black 20%, transparent 70%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 70% 30%, black 20%, transparent 70%)',
          })}
        />
      )}

      <View
        className={`mx-auto w-full max-w-6xl flex-1 justify-center px-5 py-10 ${
          wide ? 'flex-row items-center gap-16 px-10' : 'gap-10'
        }`}
      >
        <Rise className={wide ? 'flex-1' : undefined}>
          <View className="gap-8" accessibilityLabel={heading}>
            <View className="flex-row items-center gap-3">
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-mint">
                <ChefHatIcon color={INK} />
              </View>
              <Text className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>
                FitChef <Text className="text-mint">AI</Text>
              </Text>
            </View>

            <View className="gap-3">
              <Text accessibilityRole="header" className={`text-4xl font-semibold tracking-tight text-fg md:text-5xl ${fontSans}`}>
                {heading}
              </Text>
              <Text className={`leading-relaxed text-muted ${fontSans}`}>{subtitle}</Text>
            </View>

            <View className="gap-4">
              <Field
                label="E-mail"
                icon={(c) => <MailIcon color={c} />}
                placeholder="voce@email.com"
                autoComplete="email"
                keyboardType="email-address"
                inputMode="email"
                returnKeyType="next"
                value={email}
                onChangeText={setEmail}
              />
              <PasswordField
                label="Senha"
                placeholder="••••••••"
                autoComplete={confirmPassword ? 'new-password' : 'current-password'}
                returnKeyType={confirmPassword ? 'next' : 'go'}
                onSubmitEditing={confirmPassword ? undefined : handleSubmit}
                value={password}
                onChangeText={setPassword}
              />
              {confirmPassword && (
                <PasswordField
                  label="Confirmar senha"
                  placeholder="••••••••"
                  autoComplete="new-password"
                  returnKeyType="go"
                  onSubmitEditing={handleSubmit}
                  value={confirm}
                  onChangeText={setConfirm}
                />
              )}

              {error && (
                <View accessibilityLiveRegion="polite" className="rounded-2xl border border-red-400/40 bg-red-500/10 p-3">
                  <Text className={`text-red-300 ${fontSans}`}>{error}</Text>
                </View>
              )}
              {notice && (
                <View accessibilityLiveRegion="polite" className="rounded-2xl border border-mint/30 bg-mint-soft p-3">
                  <Text className={`text-mint ${fontSans}`}>{notice}</Text>
                </View>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy, busy }}
                disabled={busy}
                onPress={handleSubmit}
                className="mt-2 h-14 flex-row items-center justify-center gap-2 rounded-2xl bg-mint active:scale-[0.99] active:opacity-90"
                style={{ boxShadow: '0 0 0 1px rgba(52,229,160,0.35), 0 8px 40px -8px rgba(52,229,160,0.45)' }}
              >
                {busy ? <ActivityIndicator color={INK} /> : null}
                <Text className={`text-base font-semibold text-ink ${fontSans}`}>{busy ? busyLabel : submitLabel}</Text>
                {!busy && <ArrowRightIcon color={INK} />}
              </Pressable>
            </View>

            <View className={`flex-row flex-wrap ${wide ? 'justify-start' : 'justify-center'}`}>
              <Text className={`text-sm text-muted ${fontSans}`}>{altText} </Text>
              <Link href={altHref} className={`text-sm font-medium text-mint ${fontSans}`}>
                {altLabel}
              </Link>
            </View>
          </View>
        </Rise>

        <Rise delay={150} className={wide ? 'flex-1' : undefined}>
          {/* 4 colunas quando o card tem espaço (lado a lado no desktop ou tela média); 2 no celular. */}
          <ShowcaseCard columns={width >= 1100 || (width >= 560 && !wide) ? 4 : 2} />
        </Rise>
      </View>
    </ScrollView>
  );
}
