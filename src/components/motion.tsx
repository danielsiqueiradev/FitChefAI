import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View, type ViewStyle } from 'react-native';

export const IS_WEB = Platform.OS === 'web';

/**
 * Estilos CSS que só existem na web (keyframes, gradientes, máscara).
 * O react-native-web os repassa ao navegador; no celular não são usados.
 */
export const web = (style: Record<string, unknown>) => style as unknown as ViewStyle;

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => setReduce(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

const RISE_KEYFRAMES = [
  { from: { opacity: 0, transform: 'translateY(12px)' }, to: { opacity: 1, transform: 'none' } },
];

/**
 * Entrada suave de baixo para cima (classe .rise dos designs).
 * Na web usa CSS, para o conteúdo nunca depender de JavaScript para ficar visível.
 */
export function Rise({
  delay = 0,
  duration = 700,
  className,
  children,
}: {
  delay?: number;
  duration?: number;
  className?: string;
  children: ReactNode;
}) {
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
      duration,
      delay,
      easing: Easing.bezier(0.2, 0.7, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [reduce, delay, duration, progress]);

  if (IS_WEB) {
    return (
      <View
        className={className}
        style={
          reduce
            ? undefined
            : web({
                animationKeyframes: RISE_KEYFRAMES,
                animationDuration: `${duration}ms`,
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

/** Grade de fundo com máscara radial. Só na web; no celular o fundo fica liso. */
export function GridBackground({ maskAt = '70% 30%', inner = '20%', outer = '70%' }: { maskAt?: string; inner?: string; outer?: string }) {
  if (!IS_WEB) return null;
  const mask = `radial-gradient(ellipse at ${maskAt}, black ${inner}, transparent ${outer})`;
  return (
    <View
      pointerEvents="none"
      className="absolute inset-0"
      style={web({
        backgroundImage:
          'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
        backgroundSize: '32px 32px',
        maskImage: mask,
        WebkitMaskImage: mask,
      })}
    />
  );
}

/** Sombra com brilho verde dos botões principais. */
export const GLOW = { boxShadow: '0 0 0 1px rgba(52,229,160,0.35), 0 8px 40px -8px rgba(52,229,160,0.45)' } as ViewStyle;
