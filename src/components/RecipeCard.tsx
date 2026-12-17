import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { relativeDay } from '../domain/home';
import { recipeMeta, recipeTags, type SavedRecipe } from '../domain/recipes-view';
import { fontMono, fontSans } from '../theme/fonts';
import { ArrowRightIcon, BookmarkIcon, CheckIcon, StarIcon, XIcon } from './icons';

const MINT = '#34E5A0';
const MUTED = '#8A9890';
const DANGER = '#FF7A7A';

type Tone = 'primary' | 'accent' | 'base';

function MacroCell({ label, value, unit, tone, large }: { label: string; value: number; unit: string; tone: Tone; large?: boolean }) {
  const box = tone === 'primary' ? 'bg-mint' : tone === 'accent' ? 'border border-mint/40 bg-mint-soft' : 'border border-line bg-surface';
  const labelColor = tone === 'primary' ? 'text-ink/70' : tone === 'accent' ? 'text-mint' : 'text-muted';
  return (
    <View className={`min-w-0 flex-1 gap-1 ${large ? 'rounded-2xl p-4' : 'rounded-xl p-2.5'} ${box}`}>
      <Text numberOfLines={1} className={`text-[10px] font-semibold uppercase tracking-wider ${labelColor} ${fontSans}`}>
        {label}
      </Text>
      <Text numberOfLines={1} className={`font-semibold ${large ? 'text-2xl' : 'text-base'} ${tone === 'primary' ? 'text-ink' : 'text-fg'} ${fontMono}`}>
        {Math.round(value)}
        {unit ? <Text className={`text-xs ${tone === 'primary' ? 'text-ink/60' : 'text-muted'}`}>{unit}</Text> : null}
      </Text>
    </View>
  );
}

export function Macros({ r, large }: { r: SavedRecipe; large?: boolean }) {
  return (
    <View className={`flex-row ${large ? 'flex-wrap gap-3' : 'gap-2'}`} accessibilityLabel="Macros por porção">
      <MacroCell label="Kcal" value={r.macros.kcal} unit="" tone="primary" large={large} />
      <MacroCell label="Prot" value={r.macros.protein_g} unit="g" tone="accent" large={large} />
      <MacroCell label="Carbo" value={r.macros.carbs_g} unit="g" tone="base" large={large} />
      <MacroCell label="Gord" value={r.macros.fat_g} unit="g" tone="base" large={large} />
    </View>
  );
}

export function RecipeCard({
  r,
  basis,
  now,
  match,
  onToggleFavorite,
  onOpen,
  onDelete,
}: {
  r: SavedRecipe;
  basis: string;
  now: Date;
  match: { have: number; total: number };
  onToggleFavorite: () => void;
  onOpen: () => void;
  /** Exclui a receita. Quando ausente, o botão "x" não aparece. */
  onDelete?: () => void;
}) {
  const tags = recipeTags(r);
  // Exclusão em dois toques: o primeiro "arma" (vira "Excluir?"), o segundo confirma.
  // Funciona em web e no app, sem depender de Alert.
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <View className={`${basis} gap-5 rounded-3xl border border-line bg-surface p-5 hover:border-mint/40`}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1 gap-1">
          <Text className={`text-xs text-muted ${fontMono}`}>{recipeMeta(r, relativeDay(r.created_at, now))}</Text>
          <Text accessibilityRole="header" className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>
            {r.title}
          </Text>
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: r.is_favorite }}
            accessibilityLabel={`${r.is_favorite ? 'Remover dos salvos' : 'Salvar'}: ${r.title}`}
            onPress={onToggleFavorite}
            className={`h-9 w-9 items-center justify-center rounded-xl border ${r.is_favorite ? 'border-mint/40 bg-mint-soft' : 'border-line hover:border-mint/40'}`}
          >
            <BookmarkIcon color={r.is_favorite ? MINT : MUTED} filled={r.is_favorite} />
          </Pressable>
          {onDelete &&
            (confirmDelete ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Confirmar exclusão de ${r.title}`}
                onPress={() => {
                  setConfirmDelete(false);
                  onDelete();
                }}
                onBlur={() => setConfirmDelete(false)}
                className="h-9 flex-row items-center gap-1 rounded-xl border border-danger/50 bg-danger/10 px-2.5"
              >
                <Text className={`text-xs font-semibold text-danger ${fontSans}`}>Excluir?</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Excluir receita: ${r.title}`}
                onPress={() => setConfirmDelete(true)}
                className="h-9 w-9 items-center justify-center rounded-xl border border-line hover:border-danger/40"
              >
                <XIcon size={16} color={MUTED} />
              </Pressable>
            ))}
        </View>
      </View>

      {(tags.length > 0 || r.cooked_at) && (
        <View className="flex-row flex-wrap gap-2" accessibilityLabel="Categorias">
          {r.cooked_at && (
            <View className="flex-row items-center gap-1 rounded-lg border border-mint/40 bg-mint-soft px-2.5 py-1">
              <CheckIcon size={12} />
              <Text className={`text-xs text-mint ${fontSans}`}>Feita</Text>
            </View>
          )}
          {r.rating ? (
            <View
              accessibilityLabel={`Nota ${r.rating} de 5`}
              className="flex-row items-center gap-1 rounded-lg border border-warn/40 bg-warn-soft px-2.5 py-1"
            >
              <StarIcon size={12} filled />
              <Text className={`text-xs font-semibold text-warn ${fontMono}`}>{r.rating}</Text>
            </View>
          ) : null}
          {tags.map((t) => (
            <View key={t} className="rounded-lg border border-line px-2.5 py-1">
              <Text className={`text-xs text-fg/80 ${fontSans}`}>{t}</Text>
            </View>
          ))}
        </View>
      )}

      <Macros r={r} />

      <View className="flex-row items-center justify-between gap-3 border-t border-line pt-4">
        <Text className={`min-w-0 flex-1 text-xs text-muted ${fontSans}`}>
          {match.total > 0 ? `${match.have} de ${match.total} ingredientes na despensa` : 'Só itens básicos'}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Ver receita: ${r.title}`} onPress={onOpen} className="flex-row items-center gap-1 py-1 hover:gap-2">
          <Text className={`text-sm font-medium text-mint ${fontSans}`}>Ver receita</Text>
          <ArrowRightIcon size={16} color={MINT} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  );
}
