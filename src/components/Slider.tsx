import { useRef, useState } from 'react';
import { Platform, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

type Props = {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  accessibilityLabel: string;
  /** Texto lido pelo leitor de tela, ex.: "30 minutos". */
  valueText: (v: number) => string;
};

const THUMB = 20;

/** Valor mais próximo de `raw` na grade min..max de `step` em `step`. */
export function snap(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, raw));
  return Math.min(max, Math.max(min, min + Math.round((clamped - min) / step) * step));
}

/**
 * Controle deslizante simples (o React Native não traz um).
 * Toque ou arraste na trilha; no teclado, setas mudam um passo.
 */
export function Slider({ value, min, max, step, onChange, accessibilityLabel, valueText }: Props) {
  const width = useRef(0);
  const [focused, setFocused] = useState(false);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;

  function fromEvent(e: GestureResponderEvent) {
    if (!width.current) return;
    const x = e.nativeEvent.locationX;
    onChange(snap(min + (x / width.current) * (max - min), min, max, step));
  }

  const keyHandlers =
    Platform.OS === 'web'
      ? {
          onKeyDown: (e: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
            const k = e.nativeEvent.key;
            if (k === 'ArrowRight' || k === 'ArrowUp') onChange(snap(value + step, min, max, step));
            else if (k === 'ArrowLeft' || k === 'ArrowDown') onChange(snap(value - step, min, max, step));
            else if (k === 'Home') onChange(min);
            else if (k === 'End') onChange(max);
            else return;
            e.preventDefault?.();
          },
        }
      : {};

  return (
    <View
      accessible
      focusable
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value, text: valueText(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment') onChange(snap(value + step, min, max, step));
        if (e.nativeEvent.actionName === 'decrement') onChange(snap(value - step, min, max, step));
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onLayout={(e: LayoutChangeEvent) => (width.current = e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={fromEvent}
      onResponderMove={fromEvent}
      className={`h-8 justify-center rounded-lg ${focused ? 'outline outline-2 outline-offset-4 outline-mint' : ''}`}
      {...(keyHandlers as object)}
    >
      <View pointerEvents="none" className="h-1.5 overflow-hidden rounded-full bg-line">
        <View className="h-full rounded-full bg-mint" style={{ width: `${pct}%` }} />
      </View>
      <View
        pointerEvents="none"
        className="absolute rounded-full border-4 border-mint bg-fg"
        style={{ width: THUMB, height: THUMB, left: `${pct}%`, marginLeft: -THUMB * (pct / 100) }}
      />
    </View>
  );
}
