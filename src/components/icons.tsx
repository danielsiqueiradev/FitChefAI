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

export function LogOutIcon({ size = 16, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <Path d="m16 17 5-5-5-5" />
      <Path d="M21 12H9" />
    </Svg>
  );
}

export function SparkIcon({ size = 18, color = '#070B09', strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
    </Svg>
  );
}

export function HomeIcon({ size = 20, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z" />
    </Svg>
  );
}

export function PantryIcon({ size = 20, color = '#34E5A0', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M3 9h18v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" />
      <Path d="M3 9 5 3h14l2 6" />
      <Path d="M10 13h4" />
    </Svg>
  );
}

export function BookIcon({ size = 20, color = '#34E5A0', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
    </Svg>
  );
}

export function CalendarIcon({ size = 20, color = '#34E5A0', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Rect x="3" y="4" width="18" height="18" rx="2" />
      <Path d="M16 2v4M8 2v4M3 10h18" />
    </Svg>
  );
}

export function UserIcon({ size = 20, color = '#34E5A0', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Circle cx="12" cy="8" r="4" />
      <Path d="M4 21a8 8 0 0 1 16 0" />
    </Svg>
  );
}

export function SlidersIcon({ size = 20, color = '#34E5A0', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
    </Svg>
  );
}

export function ChevronLeftIcon({ size = 18, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="m15 18-6-6 6-6" />
    </Svg>
  );
}

export function ChevronDownIcon({ size = 16, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

export function CameraIcon({ size = 16, color = '#34E5A0', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <Circle cx="12" cy="13" r="4" />
    </Svg>
  );
}

export function PlusIcon({ size = 18, color = '#070B09', strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function SearchIcon({ size = 18, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Circle cx="11" cy="11" r="7" />
      <Path d="m20 20-3.5-3.5" />
    </Svg>
  );
}

export function PencilIcon({ size = 16, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M12 20h9" />
      <Path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </Svg>
  );
}

export function TrashIcon({ size = 16, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M3 6h18" />
      <Path d="M8 6V4h8v2" />
      <Path d="M19 6l-1 14H6L5 6" />
    </Svg>
  );
}

export function XIcon({ size = 16, color = '#8A9890', strokeWidth = 2 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M18 6 6 18M6 6l12 12" />
    </Svg>
  );
}

/** Marcador de "salvar". `filled` pinta o interior quando a receita está salva. */
export function BookmarkIcon({ size = 16, color = '#8A9890', strokeWidth = 2, filled = false }: IconProps & { filled?: boolean }) {
  return (
    <Svg {...base(size, color, strokeWidth)} fill={filled ? color : 'none'} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M19 21 12 16 5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z" />
    </Svg>
  );
}

export function CheckIcon({ size = 16, color = '#34E5A0', strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg {...base(size, color, strokeWidth)} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M20 6 9 17l-5-5" />
    </Svg>
  );
}

export function StarIcon({ size = 28, filled = false }: { size?: number; filled?: boolean }) {
  const color = filled ? '#FFB84D' : '#8A9890';
  return (
    <Svg {...base(size, color, 1.8)} fill={filled ? color : 'none'} accessibilityElementsHidden importantForAccessibility="no">
      <Path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9Z" />
    </Svg>
  );
}
