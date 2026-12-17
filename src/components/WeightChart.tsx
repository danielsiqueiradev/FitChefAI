import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import type { WeightPoint } from '../domain/profile-view';

const MINT = '#34E5A0';
const MUTED = '#8A9890';
const GRID = '#243024';

const PAD = { left: 44, right: 16, top: 14, bottom: 26 };

/** 'YYYY-MM-DD' -> 'dd/mm'. */
export function formatDayShort(day: string): string {
  const [, m, d] = day.split('-');
  return m && d ? `${d}/${m}` : day;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');

/** Gráfico de linha do peso ao longo do tempo (espaçamento uniforme entre pontos). */
export function WeightChart({ points, width = 320, height = 180 }: { points: WeightPoint[]; width?: number; height?: number }) {
  if (points.length === 0) return null;

  const weights = points.map((p) => p.weight);
  let lo = Math.min(...weights);
  let hi = Math.max(...weights);
  if (hi - lo < 1) {
    lo -= 0.5;
    hi += 0.5;
  }
  const pad = (hi - lo) * 0.1;
  lo -= pad;
  hi += pad;

  const innerW = Math.max(1, width - PAD.left - PAD.right);
  const innerH = Math.max(1, height - PAD.top - PAD.bottom);
  const x = (i: number) => (points.length === 1 ? PAD.left + innerW / 2 : PAD.left + (i / (points.length - 1)) * innerW);
  const y = (w: number) => PAD.top + (1 - (w - lo) / (hi - lo)) * innerH;

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.weight).toFixed(1)}`).join(' ');
  const last = points.length - 1;

  return (
    <Svg width={width} height={height} accessibilityLabel="Gráfico de evolução do peso">
      {[lo + pad, hi - pad].map((v) => (
        <Line key={v} x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
      ))}
      {[lo + pad, hi - pad].map((v) => (
        <SvgText key={`t${v}`} x={PAD.left - 6} y={y(v) + 3} fontSize={10} fill={MUTED} textAnchor="end">
          {fmt(v)}
        </SvgText>
      ))}
      {points.length > 1 && <Path d={path} stroke={MINT} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />}
      {points.map((p, i) => (
        <Circle key={p.day} cx={x(i)} cy={y(p.weight)} r={3.5} fill={MINT} />
      ))}
      {points.length === 1 && (
        <SvgText x={x(0)} y={y(points[0].weight) - 10} fontSize={11} fill={MINT} textAnchor="middle">
          {fmt(points[0].weight)} kg
        </SvgText>
      )}
      <SvgText x={points.length === 1 ? x(0) : PAD.left} y={height - 8} fontSize={10} fill={MUTED} textAnchor={points.length === 1 ? 'middle' : 'start'}>
        {formatDayShort(points[0].day)}
      </SvgText>
      {points.length > 1 && (
        <SvgText x={x(last)} y={height - 8} fontSize={10} fill={MUTED} textAnchor="end">
          {formatDayShort(points[last].day)}
        </SvgText>
      )}
    </Svg>
  );
}
