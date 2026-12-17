import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import {
  CREATIVITY_LEVELS,
  DEFAULT_AI_PREFERENCES,
  DIET_TAGS,
  MODEL_TIERS,
  NOTES_MAX,
  PREP_MAX,
  PREP_MIN,
  PREP_STEP,
  SERVINGS_MAX,
  SERVINGS_MIN,
  creativityLevel,
  previewLines,
  tierLabel,
  type AiPreferences,
  type DietTag,
} from '../../supabase/functions/_shared/ai-preferences';
import { ChevronLeftIcon, PlusIcon, SlidersIcon, SparkIcon } from '../../src/components/icons';
import { GLOW, GridBackground, Rise } from '../../src/components/motion';
import { Slider } from '../../src/components/Slider';
import { isCurrentUserAdmin } from '../../src/services/admin';
import { getAiPreferences, saveAiPreferences, type SaveAiPreferencesResult } from '../../src/services/aiPreferences';
import { fontMono, fontSans } from '../../src/theme/fonts';

const INK = '#070B09';
const MINT = '#34E5A0';
const MUTED = '#8A9890';

export interface AiSettingsApi {
  load(): Promise<AiPreferences>;
  save(p: AiPreferences): Promise<SaveAiPreferencesResult>;
  isAdmin(): Promise<boolean>;
}

const supabaseApi: AiSettingsApi = {
  load: getAiPreferences,
  save: saveAiPreferences,
  isAdmin: () => isCurrentUserAdmin().catch(() => false),
};

export default function AiSettingsScreen() {
  return <AiSettingsView api={supabaseApi} />;
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={`gap-4 rounded-3xl border border-line bg-surface p-5 md:p-6 ${className ?? ''}`}>{children}</View>;
}

function Label({ children }: { children: string }) {
  return <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>{children}</Text>;
}

function ToggleRow({
  title,
  description,
  value,
  onChange,
  last,
}: {
  title: string;
  description: string;
  value: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={title}
      accessibilityHint={description}
      onPress={() => onChange(!value)}
      className={`flex-row items-center justify-between gap-4 p-4 ${last ? '' : 'border-b border-line'}`}
    >
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className={`text-sm font-medium text-fg ${fontSans}`}>{title}</Text>
        <Text className={`text-xs leading-relaxed text-muted ${fontSans}`}>{description}</Text>
      </View>
      {/* Interruptor desenhado como no design; o toque vale para a linha inteira. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no"
        className={`h-6 w-11 justify-center rounded-full px-0.5 ${value ? 'bg-mint' : 'bg-line'}`}
      >
        <View
          className={`h-5 w-5 rounded-full ${value ? 'bg-ink' : 'bg-fg'}`}
          style={{ transform: [{ translateX: value ? 20 : 0 }] }}
        />
      </View>
    </Pressable>
  );
}

/** Parte visual de "Configurar IA". Recebe as operações de dados por `api`. */
export function AiSettingsView({ api }: { api: AiSettingsApi }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const md = width >= 768;
  const sm = width >= 640;

  const [prefs, setPrefs] = useState<AiPreferences>(DEFAULT_AI_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [admin, setAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    Promise.all([api.load(), api.isAdmin()])
      .then(([p, a]) => {
        setPrefs(p);
        setAdmin(a);
      })
      .catch(() => setStatus({ kind: 'error', text: 'Não foi possível carregar suas preferências. Mostrando o padrão.' }))
      .finally(() => setLoading(false));
  }, [api]);

  const set = <K extends keyof AiPreferences>(key: K, value: AiPreferences[K]) => {
    setPrefs((p) => ({ ...p, [key]: value }));
    setStatus(null);
  };
  const toggleDiet = (t: DietTag) =>
    set('diet_tags', prefs.diet_tags.includes(t) ? prefs.diet_tags.filter((x) => x !== t) : [...prefs.diet_tags, t]);

  const lines = useMemo(() => previewLines(prefs), [prefs]);

  async function onSave() {
    setSaving(true);
    setStatus(null);
    const r = await api.save(prefs);
    setSaving(false);
    if (r.ok) {
      setPrefs(r.value);
      setStatus({ kind: 'ok', text: 'Configurações salvas. Valem para as próximas receitas.' });
    } else {
      setStatus({ kind: 'error', text: r.errors.join(' ') });
    }
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-ink">
        <ActivityIndicator color={MINT} />
      </View>
    );
  }

  const preview = (
    <Card className="gap-5">
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-mint">
          <SparkIcon size={20} color={INK} />
        </View>
        <View>
          <Text accessibilityRole="header" className={`text-sm font-semibold text-fg ${fontSans}`}>
            Como a IA vai cozinhar
          </Text>
          <Text className={`text-xs text-muted ${fontMono}`}>Modelo {tierLabel(prefs.model_tier).toLowerCase()}</Text>
        </View>
      </View>

      <View className="gap-3">
        {lines.map((l) => (
          <View key={l} className="flex-row gap-3">
            <View className="mt-2 h-1.5 w-1.5 rounded-full bg-mint" />
            <Text className={`min-w-0 flex-1 text-sm leading-relaxed text-fg/90 ${fontSans}`}>{l}</Text>
          </View>
        ))}
      </View>

      <View className="gap-3 border-t border-line pt-5">
        {status && (
          <Text
            accessibilityLiveRegion="polite"
            className={`text-sm ${status.kind === 'ok' ? 'text-mint' : 'text-danger'} ${fontSans}`}
          >
            {status.text}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saving, busy: saving }}
          disabled={saving}
          onPress={onSave}
          className="h-12 flex-row items-center justify-center gap-2 rounded-2xl bg-mint px-6 active:opacity-90"
          style={GLOW}
        >
          {saving && <ActivityIndicator color={INK} />}
          <Text className={`font-semibold text-ink ${fontSans}`}>{saving ? 'Salvando…' : 'Salvar configurações'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setPrefs({ ...DEFAULT_AI_PREFERENCES });
            setStatus({ kind: 'ok', text: 'Padrão restaurado. Salve para aplicar.' });
          }}
          className="h-10 items-center justify-center rounded-xl"
        >
          <Text className={`text-sm text-muted hover:text-fg ${fontSans}`}>Restaurar padrão</Text>
        </Pressable>
      </View>
    </Card>
  );

  return (
    <View className="flex-1 bg-ink">
      <GridBackground maskAt="50% 0%" inner="15%" outer="65%" />
      <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-5xl gap-6 px-5 pb-10 pt-8" keyboardShouldPersistTaps="handled">
        <Rise duration={500} className="gap-2">
          <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg md:text-4xl ${fontSans}`}>
            Seu chef de IA
          </Text>
          <Text className={`max-w-xl leading-relaxed text-muted ${fontSans}`}>
            Defina como a IA cria suas receitas. Essas preferências valem para todas as gerações.
          </Text>
        </Rise>

        <View className={md ? 'flex-row items-start gap-6' : 'gap-6'}>
          <View className={`gap-6 ${md ? 'flex-[3]' : ''}`}>
            <Rise duration={500} delay={50}>
              <Card>
                <View className="gap-1">
                  <Text accessibilityRole="header" className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>
                    Modelo
                  </Text>
                  <Text className={`text-sm leading-relaxed text-muted ${fontSans}`}>
                    Modelos mais leves respondem mais rápido; o avançado detalha melhor os macros.
                  </Text>
                </View>
                <View className={sm ? 'flex-row gap-3' : 'gap-3'} accessibilityRole="radiogroup" accessibilityLabel="Modelo de IA">
                  {MODEL_TIERS.map((m) => {
                    const on = m.id === prefs.model_tier;
                    return (
                      <Pressable
                        key={m.id}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={`${m.label}: ${m.description}`}
                        onPress={() => set('model_tier', m.id)}
                        className={`gap-2 rounded-2xl border p-4 ${sm ? 'min-w-0 flex-1' : ''} ${
                          on ? 'border-mint bg-mint-soft' : 'border-line bg-surface hover:border-fg/20'
                        }`}
                      >
                        <View className="flex-row flex-wrap items-center justify-between gap-2">
                          <Text className={`font-semibold ${on ? 'text-mint' : 'text-fg'} ${fontSans}`}>{m.label}</Text>
                          <View className={`rounded-md px-1.5 py-0.5 ${on ? 'bg-mint' : 'border border-line'}`}>
                            <Text className={`text-[10px] ${on ? 'text-ink' : 'text-muted'} ${fontMono}`}>{m.tag}</Text>
                          </View>
                        </View>
                        <Text className={`text-xs leading-relaxed text-muted ${fontSans}`}>{m.description}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>
            </Rise>

            <Rise duration={500} delay={100}>
              <Card className="gap-6">
                <Text accessibilityRole="header" className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>
                  Preferências das receitas
                </Text>

                <View className="gap-3">
                  <Label>Restrições alimentares</Label>
                  <View className="flex-row flex-wrap gap-2" accessibilityLabel="Restrições alimentares">
                    {DIET_TAGS.map((t) => {
                      const on = prefs.diet_tags.includes(t.id);
                      return (
                        <Pressable
                          key={t.id}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: on }}
                          onPress={() => toggleDiet(t.id)}
                          className={`h-9 flex-row items-center rounded-full border px-4 ${
                            on ? 'border-mint bg-mint' : 'border-line bg-surface'
                          }`}
                        >
                          <Text className={`text-sm ${on ? 'font-medium text-ink' : 'text-muted'} ${fontSans}`}>{t.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Pressable accessibilityRole="link" onPress={() => router.navigate('/profile')} className="self-start">
                    <Text className={`text-xs text-muted ${fontSans}`}>
                      Alergias e alimentos específicos ficam no <Text className="text-mint">Perfil</Text>.
                    </Text>
                  </Pressable>
                </View>

                <View className="gap-3">
                  <View className="flex-row items-center justify-between">
                    <Label>Tempo máximo de preparo</Label>
                    <View className="rounded-lg bg-mint-soft px-2.5 py-1">
                      <Text className={`text-sm font-semibold text-mint ${fontMono}`}>{prefs.max_prep_minutes} min</Text>
                    </View>
                  </View>
                  <Slider
                    value={prefs.max_prep_minutes}
                    min={PREP_MIN}
                    max={PREP_MAX}
                    step={PREP_STEP}
                    onChange={(v) => set('max_prep_minutes', v)}
                    accessibilityLabel="Tempo máximo de preparo"
                    valueText={(v) => `${v} minutos`}
                  />
                  <View className="flex-row justify-between" accessibilityElementsHidden importantForAccessibility="no">
                    <Text className={`text-xs text-muted ${fontMono}`}>{PREP_MIN} min</Text>
                    <Text className={`text-xs text-muted ${fontMono}`}>{PREP_MAX} min</Text>
                  </View>
                </View>

                <View className={sm ? 'flex-row items-end justify-between gap-3' : 'gap-3'}>
                  <View className="gap-1">
                    <Label>Porções por receita</Label>
                    <Text className={`text-xs text-muted ${fontSans}`}>Os macros são exibidos por porção.</Text>
                  </View>
                  <View className="flex-row items-center gap-1 self-start rounded-xl border border-line bg-ink/40 p-1" accessibilityLabel="Porções por receita">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Diminuir porções"
                      accessibilityState={{ disabled: prefs.servings <= SERVINGS_MIN }}
                      disabled={prefs.servings <= SERVINGS_MIN}
                      onPress={() => set('servings', Math.max(SERVINGS_MIN, prefs.servings - 1))}
                      className={`h-9 w-9 items-center justify-center rounded-lg ${prefs.servings <= SERVINGS_MIN ? 'opacity-40' : 'hover:bg-surface'}`}
                    >
                      <View className="h-0.5 w-3.5 rounded-full bg-muted" />
                    </Pressable>
                    <Text accessibilityLiveRegion="polite" className={`w-10 text-center text-lg font-semibold text-fg ${fontMono}`}>
                      {prefs.servings}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Aumentar porções"
                      accessibilityState={{ disabled: prefs.servings >= SERVINGS_MAX }}
                      disabled={prefs.servings >= SERVINGS_MAX}
                      onPress={() => set('servings', Math.min(SERVINGS_MAX, prefs.servings + 1))}
                      className={`h-9 w-9 items-center justify-center rounded-lg ${prefs.servings >= SERVINGS_MAX ? 'opacity-40' : 'hover:bg-surface'}`}
                    >
                      <PlusIcon size={16} color={MUTED} />
                    </Pressable>
                  </View>
                </View>

                <View className="gap-3">
                  <Label>Criatividade</Label>
                  <View className="flex-row gap-1 rounded-xl border border-line bg-ink/40 p-1" accessibilityRole="radiogroup" accessibilityLabel="Criatividade">
                    {CREATIVITY_LEVELS.map((c) => {
                      const on = c.id === prefs.creativity;
                      return (
                        <Pressable
                          key={c.id}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: on }}
                          onPress={() => set('creativity', c.id)}
                          className={`h-10 flex-1 items-center justify-center rounded-lg ${on ? 'bg-mint' : ''}`}
                        >
                          <Text className={`text-sm ${on ? 'font-semibold text-ink' : 'text-muted'} ${fontSans}`}>{c.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text className={`text-xs leading-relaxed text-muted ${fontSans}`}>{creativityLevel(prefs.creativity).description}</Text>
                </View>

                <View className="rounded-2xl border border-line">
                  <ToggleRow
                    title="Usar só o que tenho na despensa"
                    description="Desligado, a tela de receitas abre com o Modo Quase: até 20% dos ingredientes podem faltar."
                    value={prefs.only_pantry}
                    onChange={(v) => set('only_pantry', v)}
                  />
                  <ToggleRow
                    title="Priorizar minhas metas de macros"
                    description="Ajusta as quantidades para caber no que falta do seu dia."
                    value={prefs.use_macros}
                    onChange={(v) => set('use_macros', v)}
                    last
                  />
                </View>

                <View className="gap-2">
                  <Label>Instruções extras para o chef</Label>
                  <TextInput
                    accessibilityLabel="Instruções extras para o chef"
                    multiline
                    numberOfLines={3}
                    maxLength={NOTES_MAX}
                    placeholder="Ex.: Não gosto de coentro. Prefiro receitas na airfryer."
                    placeholderTextColor="rgba(138,152,144,0.6)"
                    value={prefs.notes}
                    onChangeText={(t) => set('notes', t.slice(0, NOTES_MAX))}
                    textAlignVertical="top"
                    className={`min-h-[88px] rounded-xl border border-line bg-ink/40 px-4 py-3 text-sm leading-relaxed text-fg outline-none focus:border-mint/60 ${fontSans}`}
                  />
                  <Text className={`self-end text-xs text-muted ${fontMono}`}>
                    {prefs.notes.length}/{NOTES_MAX}
                  </Text>
                </View>
              </Card>
            </Rise>

            {admin && (
              <Rise duration={500} delay={125}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Chave da API do Gemini, só para o administrador"
                  onPress={() => router.navigate('/admin-ai')}
                  className="flex-row items-center gap-4 rounded-3xl border border-dashed border-line p-5 hover:border-mint/40"
                >
                  <View className="h-10 w-10 items-center justify-center rounded-xl bg-mint-soft">
                    <SlidersIcon />
                  </View>
                  <View className="min-w-0 flex-1 gap-0.5">
                    <Text className={`font-medium text-fg ${fontSans}`}>Chave da API e modelos</Text>
                    <Text className={`text-xs text-muted ${fontSans}`}>Só para o administrador. Troque a chave quando os tokens acabarem.</Text>
                  </View>
                  <View style={{ transform: [{ rotate: '180deg' }] }}>
                    <ChevronLeftIcon />
                  </View>
                </Pressable>
              </Rise>
            )}
          </View>

          <Rise duration={500} delay={150} className={md ? 'flex-[2]' : undefined}>
            {preview}
          </Rise>
        </View>
      </ScrollView>
    </View>
  );
}
