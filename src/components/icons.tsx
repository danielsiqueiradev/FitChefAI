import Svg, { Circle, Path, Rect } from 'react-native-svg';

type IconProps = { size?: number; color?: string; strokeWidth?: number };

const base = (size: number, color: string, strokeWidth: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: color,
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

export function ChefHatIcon({ size = 20, color = '#070B09', strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z" />
      <Path d="M6 17h12" />
    </Svg>
  );
}

export function MailIcon({ size = 18, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Rect x="2" y="4" width="20" height="16" rx="2" />
      <Path d="m22 7-10 6L2 7" />
    </Svg>
  );
}

export function LockIcon({ size = 18, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Rect x="3" y="11" width="18" height="11" rx="2" />
      <Path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </Svg>
  );
}

export function EyeIcon({ size = 18, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <Circle cx="12" cy="12" r="3" />
    </Svg>
  );
}

export function EyeOffIcon({ size = 18, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M10.7 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.2" />
      <Path d="M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
      <Path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <Path d="m2 2 20 20" />
    </Svg>
  );
}

export function ArrowRightIcon({ size = 18, color = '#070B09', strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M5 12h14M13 6l6 6-6 6" />
    </Svg>
  );
}
