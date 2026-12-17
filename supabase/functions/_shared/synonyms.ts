// Lógica pura (sem I/O) compatível com Deno e Vitest.
// Nomes regionais de alimentos (Ingredient_Synonyms, Requisito 11.7).
import { normalizeText } from './recipe-filter.ts';
import type { PortionCategory } from './portion-rules.ts';

export interface SynonymGroup {
  canonical: string;
  category: PortionCategory;
  /** Termos normalizados (sem acento, minúsculos). */
  terms: string[];
}

/**
 * Dicionário fixo e conservador.
 *
 * Cuidado com "carne": o termo solto NÃO entra no grupo bovino, senão "carne de porco" ou
 * "carne de frango" seriam tratadas como carne bovina. Por isso o grupo usa só termos
 * compostos ('carne de vaca', 'carne de boi', 'bife').
 */
export const SYNONYM_GROUPS: SynonymGroup[] = [
  { canonical: 'mandioca', category: 'carb_cooked', terms: ['mandioca', 'aipim', 'macaxeira'] },
  {
    canonical: 'tangerina',
    category: 'other',
    terms: ['tangerina', 'mexerica', 'mimosa', 'bergamota', 'pocan', 'vergamota'],
  },
  { canonical: 'abobora', category: 'carb_cooked', terms: ['abobora', 'jerimum', 'moranga'] },
  { canonical: 'amendoim', category: 'other', terms: ['amendoim', 'mendoim'] },
  { canonical: 'maracuja', category: 'other', terms: ['maracuja', 'maracuja-azedo'] },
  { canonical: 'mexilhao', category: 'other', terms: ['mexilhao', 'marisco'] },
  { canonical: 'carne', category: 'protein', terms: ['carne de vaca', 'carne de boi', 'bife'] },
  { canonical: 'farinha de mandioca', category: 'other', terms: ['farinha de mandioca', 'farofa'] },
  { canonical: 'abacaxi', category: 'other', terms: ['abacaxi', 'ananas'] },
  { canonical: 'cebolinha', category: 'seasoning', terms: ['cebolinha', 'cebola-verde'] },
];

function words(text: string): string[] {
  return normalizeText(text).split(/[^a-z0-9]+/).filter(Boolean);
}

/** Termo casa como sequência de palavras inteiras, com plural simples na última. */
function termInWords(ws: string[], term: string): boolean {
  const parts = words(term);
  if (parts.length === 0) return false;
  for (let i = 0; i + parts.length <= ws.length; i++) {
    let ok = true;
    for (let j = 0; j < parts.length; j++) {
      const w = ws[i + j];
      const p = parts[j];
      const last = j === parts.length - 1;
      if (last ? w !== p && w !== `${p}s` && w !== `${p}es` : w !== p) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function findGroup(name: string): SynonymGroup | null {
  const ws = words(name);
  if (ws.length === 0) return null;
  // O termo mais longo vence: "farinha de mandioca" não é "mandioca".
  let best: SynonymGroup | null = null;
  let bestLen = 0;
  for (const group of SYNONYM_GROUPS) {
    for (const term of group.terms) {
      const len = words(term).length;
      if (len > bestLen && termInWords(ws, term)) {
        best = group;
        bestLen = len;
      }
    }
  }
  return best;
}

/** Canonical_Name do grupo que casa com o nome, ou null. */
export function synonymCanonical(name: string): string | null {
  return findGroup(name)?.canonical ?? null;
}

/** Categoria de porção do grupo que casa com o nome, ou null. */
export function synonymCategory(name: string): PortionCategory | null {
  return findGroup(name)?.category ?? null;
}

/** Mesmo alimento: mesmo grupo, ou nomes iguais como palavras. */
export function sameFood(a: string, b: string): boolean {
  const ca = synonymCanonical(a);
  const cb = synonymCanonical(b);
  if (ca !== null && ca === cb) return true;
  const wa = words(a).join(' ');
  const wb = words(b).join(' ');
  return wa !== '' && wa === wb;
}

/** Acrescenta os sinônimos de cada termo; devolve a união normalizada e sem duplicatas. */
export function expandTerms(terms: string[]): string[] {
  const out = new Set<string>();
  for (const term of terms) {
    const normalized = normalizeText(term);
    if (normalized) out.add(normalized);
    const group = findGroup(term);
    if (group) for (const t of group.terms) out.add(t);
  }
  return [...out];
}
