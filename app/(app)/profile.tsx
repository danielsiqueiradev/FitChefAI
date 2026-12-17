import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { Goal, NutritionProfileInput } from '../../src/domain';
import { avatarInitial, firstName, formatInt } from '../../src/domain/home';
import { parseQuantity } from '../../src/domain/pantry-view';
import { GOAL_PRESETS, computeBmi, goalLabel, macroCheck, macroSplit, suggestTargets, weightSeries } from '../../src/domain/profile-view';
import { WeightChart } from '../../src/components/WeightChart';
import { CameraIcon, LogOutIcon, PlusIcon, SparkIcon, XIcon } from '../../src/components/icons';
import { GLOW, GridBackground, Rise } from '../../src/components/motion';
import { signOut } from '../../src/services/auth';
import { getAvatarUrl, getProfile, getWeightLogs, saveProfile, uploadAvatar, type AvatarResult, type SaveProfileResult } from '../../src/services/profile';
import { supabase } from '../../src/services/supabase';
import { fontMono, fontSans } from '../../src/theme/fonts';

const INK = '#070B09';
const MINT = '#34E5A0';
const DANGER = '#FF7A7A';
const MUTED = '#8A9890';

type WeightLog = { day: string; weight_kg: number };

export interface ProfileApi {
  load(): Promise<{ profile: NutritionProfileInput | null; name: string | null; email: string | null; avatarUrl: string | null }>;
  save(input: NutritionProfileInput): Promise<SaveProfileResult>;
  loadWeightLogs(): Promise<WeightLog[]>;
  uploadAvatar(uri: string, ext: string): Promise<AvatarResult>;
  signOut(): Promise<void>;
}

const supabaseApi: ProfileApi = {
  async load() {
    const [{ data }, profile, avatarUrl] = await Promise.all([supabase.auth.getUser(), getProfile(), getAvatarUrl()]);
    return {
      profile,
      name: firstName(data.user?.user_metadata as Record<string, unknown> | undefined),
      email: data.user?.email ?? null,
      avatarUrl,
    };
  },
  save: (input) => saveProfile(input),
  loadWeightLogs: () => getWeightLogs(),
  uploadAvatar: (uri, ext) => uploadAvatar(uri, ext),
  signOut: () => signOut(),
};

export default function ProfileScreen() {
  return <ProfileView api={supabaseApi} />;
}

const toText = (n: number | null | undefined) => (n == null || !Number.isFinite(n) || n === 0 ? '' : String(n).replace('.', ','));

function NumberField({
  label,
  suffix,
  big,
  className,
  ...input
}: { label: string; suffix: string; big?: boolean; className?: string } & ComponentProps<typeof TextInput>) {
  const [focused, setFocused] = useState(false);
  return (
    <View className={`gap-2 ${className ?? ''}`}>
      <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>{label}</Text>
      <View
        className={`flex-row items-center bg-ink/40 px-4 ${big ? 'h-14 rounded-2xl' : 'h-12 rounded-xl'} border ${
          big ? (focused ? 'border-mint' : 'border-mint/40') : focused ? 'border-mint/60' : 'border-line'
        }`}
      >
        <TextInput
          accessibilityLabel={`${label} (${suffix})`}
          placeholderTextColor="rgba(138,152,144,0.5)"
          keyboardType="decimal-pad"
          inputMode="decimal"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className={`min-w-0 flex-1 text-fg outline-none ${big ? 'text-xl font-semibold' : ''} ${fontMono}`}
          {...input}
        />
        <Text className={`text-sm ${big ? 'font-medium text-mint' : 'text-muted'} ${fontSans}`}>{suffix}</Text>
      </View>
    </View>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={`gap-4 rounded-3xl border border-line bg-surface p-5 md:p-6 ${className ?? ''}`}>{children}</View>;
}

function CardTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View className="gap-1">
      <Text accessibilityRole="header" className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>
        {title}
      </Text>
      {subtitle ? <Text className={`text-sm leading-relaxed text-muted ${fontSans}`}>{subtitle}</Text> : null}
    </View>
  );
}

/** Parte visual do Perfil. Recebe as operações de dados por `api`. */
export function ProfileView({ api }: { api: ProfileApi }) {
  const { width } = useWindowDimensions();
  const md = width >= 768;
  const sm = width >= 640;

  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<{ name: string | null; email: string | null }>({ name: null, email: null });
  const [goal, setGoal] = useState<Goal>('maintenance');
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [logs, setLogs] = useState<WeightLog[]>([]);
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [restrictions, setRestrictions] = useState<string[]>([]);
  const [newRestriction, setNewRestriction] = useState('');
  const [weightError, setWeightError] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  useEffect(() => {
    api
      .loadWeightLogs()
      .then(setLogs)
      .catch(() => setLogs([]));
    api
      .load()
      .then(({ profile, name, email, avatarUrl }) => {
        setAccount({ name, email });
        setAvatarUrl(avatarUrl);
        if (!profile) return;
        setGoal(profile.goal);
        setWeight(toText(profile.weight_kg));
        setHeight(toText(profile.height_cm));
        setKcal(toText(profile.daily_kcal_target));
        setProtein(toText(profile.protein_target_g));
        setCarbs(toText(profile.carbs_target_g));
        setFat(toText(profile.fat_target_g));
        setRestrictions(profile.restrictions);
      })
      .catch(() => setErrors(['Não foi possível carregar seu perfil. Tente de novo.']))
      .finally(() => setLoading(false));
  }, [api]);

  const num = (s: string) => {
    const n = parseQuantity(s);
    return Number.isFinite(n) ? n : 0;
  };
  const split = useMemo(() => macroSplit(num(protein), num(carbs), num(fat)), [protein, carbs, fat]);
  const check = macroCheck(num(kcal), split.total);

  async function pickAvatar() {
    if (avatarBusy) return;
    setAvatarError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setAvatarError('Permita o acesso às fotos para escolher uma imagem.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    const ext = (asset.uri.split('.').pop() ?? 'jpg').split('?')[0].toLowerCase();
    setAvatarBusy(true);
    const result = await api.uploadAvatar(asset.uri, ext).catch(
      (): AvatarResult => ({ ok: false, error: 'Não foi possível enviar a foto. Tente de novo.' }),
    );
    setAvatarBusy(false);
    if (result.ok) setAvatarUrl(result.url);
    else setAvatarError(result.error);
  }

  function suggest() {
    const w = parseQuantity(weight);
    const t = suggestTargets(w, goal);
    if (!t) {
      setWeightError('Informe um peso entre 30 e 300 kg para sugerir metas.');
      return;
    }
    setWeightError(null);
    setKcal(String(t.kcal));
    setProtein(String(t.protein_g));
    setCarbs(String(t.carbs_g));
    setFat(String(t.fat_g));
    setStatus(null);
  }

  const addRestriction = useCallback(() => {
    const r = newRestriction.trim();
    if (r && !restrictions.some((x) => x.toLowerCase() === r.toLowerCase())) setRestrictions((prev) => [...prev, r]);
    setNewRestriction('');
  }, [newRestriction, restrictions]);

  async function onSave() {
    setStatus(null);
    const local: string[] = [];
    const parsed = (s: string) => (s.trim() === '' ? NaN : parseQuantity(s));
    const k = parsed(kcal);
    const values = { p: parsed(protein), c: parsed(carbs), f: parsed(fat) };
    if (!(k > 0)) local.push('Informe a meta de calorias.');
    if (![values.p, values.c, values.f].every((v) => v >= 0)) local.push('Preencha proteína, carboidratos e gorduras.');
    const w = weight.trim() === '' ? null : parseQuantity(weight);
    if (w !== null && !(w >= 30 && w <= 300)) local.push('O peso deve estar entre 30 e 300 kg.');
    const h = height.trim() === '' ? null : parseQuantity(height);
    if (h !== null && !(h >= 100 && h <= 250)) local.push('A altura deve estar entre 100 e 250 cm.');
    if (local.length) {
      setErrors(local);
      return;
    }
    setErrors([]);
    setSaving(true);
    const result = await api.save({
      goal,
      weight_kg: w,
      height_cm: h,
      daily_kcal_target: k,
      protein_target_g: values.p,
      carbs_target_g: values.c,
      fat_target_g: values.f,
      restrictions,
    });
    setSaving(false);
    if (result.ok) {
      setStatus('Perfil salvo.');
      api.loadWeightLogs().then(setLogs).catch(() => {});
    } else setErrors(result.errors);
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-ink">
        <ActivityIndicator color={MINT} />
      </View>
    );
  }

  const initial = avatarInitial(account.name, account.email);
  const checkBox =
    check.tone === 'ok'
      ? 'border-mint/30 bg-mint-soft'
      : check.tone === 'off'
        ? 'border-danger/30 bg-danger/10'
        : 'border-line';
  const checkText = check.tone === 'ok' ? 'text-mint' : check.tone === 'off' ? 'text-danger' : 'text-muted';
  const checkMsg =
    check.tone === 'ok'
      ? 'Os macros batem com a meta de calorias.'
      : check.tone === 'off'
        ? `Os macros somam ${formatInt(split.total)} kcal, ${formatInt(Math.abs(check.diff))} kcal ${check.diff > 0 ? 'acima' : 'abaixo'} da meta.`
        : 'Preencha as metas para ver o resumo.';
  const bmi = computeBmi(num(weight), num(height));
  const bmiTone = !bmi ? 'text-muted' : bmi.category === 'normal' ? 'text-mint' : bmi.category === 'obese' ? 'text-danger' : 'text-warn';
  const points = weightSeries(logs);
  const contentWidth = Math.min(width, 1024) - 40;
  const chartWidth = Math.max(240, Math.min(md ? Math.floor(((contentWidth - 24) * 3) / 5) - 48 : contentWidth - 42, 640));
  const show = (s: string) => (num(s) > 0 ? formatInt(num(s)) : '—');

  const goalCards = (
    <View className={sm ? 'flex-row gap-3' : 'gap-3'} accessibilityRole="radiogroup" accessibilityLabel="Objetivo">
      {GOAL_PRESETS.map((g) => {
        const on = g.id === goal;
        return (
          <Pressable
            key={g.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${g.label}: ${g.description}`}
            onPress={() => setGoal(g.id)}
            className={`gap-1 rounded-2xl border p-4 ${sm ? 'min-w-0 flex-1' : ''} ${
              on ? 'border-mint bg-mint-soft' : 'border-line bg-surface hover:border-fg/20'
            }`}
          >
            <View className="flex-row items-center justify-between">
              <Text className={`font-semibold ${on ? 'text-mint' : 'text-fg'} ${fontSans}`}>{g.label}</Text>
              <View className={`h-4 w-4 items-center justify-center rounded-full border ${on ? 'border-mint' : 'border-line'}`}>
                {on && <View className="h-2 w-2 rounded-full bg-mint" />}
              </View>
            </View>
            <Text className={`text-xs leading-relaxed text-muted ${fontSans}`}>{g.description}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  const summary = (
    <Card className="gap-5">
      <View className="flex-row items-center justify-between">
        <Text accessibilityRole="header" className={`text-sm font-medium text-fg/80 ${fontSans}`}>
          Resumo das metas
        </Text>
        <View className="rounded-full border border-mint/30 bg-mint-soft px-3 py-1">
          <Text className={`text-xs font-medium text-mint ${fontSans}`}>{goalLabel(goal)}</Text>
        </View>
      </View>

      <View className="flex-row flex-wrap gap-3">
        <View className="w-full gap-1 rounded-2xl bg-mint p-4">
          <Text className={`text-xs font-semibold uppercase tracking-wider text-ink/70 ${fontSans}`}>Kcal</Text>
          <Text className={`text-3xl font-semibold text-ink ${fontMono}`}>{show(kcal)}</Text>
        </View>
        {(
          [
            ['Proteína', protein, 'accent'],
            ['Carbo', carbs, 'plain'],
            ['Gordura', fat, 'plain'],
          ] as const
        ).map(([label, value, tone], i) => (
          <View
            key={label}
            className={`${i === 2 ? 'w-full' : 'basis-[46%] flex-grow'} gap-1 rounded-2xl p-3 ${
              tone === 'accent' ? 'border border-mint/40 bg-mint-soft' : 'border border-line bg-surface'
            }`}
          >
            <Text className={`text-[10px] font-semibold uppercase tracking-wider ${tone === 'accent' ? 'text-mint' : 'text-muted'} ${fontSans}`}>
              {label}
            </Text>
            <Text className={`text-lg font-semibold text-fg ${fontMono}`}>
              {show(value)}
              <Text className="text-xs text-muted">{show(value) === '—' ? '' : ' g'}</Text>
            </Text>
          </View>
        ))}
      </View>

      <View className="gap-3">
        <View className="flex-row items-center justify-between">
          <Text className={`text-xs text-muted ${fontSans}`}>Distribuição das calorias</Text>
          <Text className={`text-xs text-fg ${fontMono}`}>{formatInt(split.total)} kcal</Text>
        </View>
        <View className="h-2.5 flex-row gap-0.5 overflow-hidden rounded-full bg-line" accessibilityElementsHidden importantForAccessibility="no">
          <View className="h-full bg-mint" style={{ width: `${split.pct.protein}%` }} />
          <View className="h-full bg-mint/45" style={{ width: `${split.pct.carbs}%` }} />
          <View className="h-full bg-fg/60" style={{ width: `${split.pct.fat}%` }} />
        </View>
        <View className="flex-row flex-wrap gap-x-4 gap-y-1">
          {(
            [
              ['Prot', split.pct.protein, 'bg-mint'],
              ['Carbo', split.pct.carbs, 'bg-mint/45'],
              ['Gord', split.pct.fat, 'bg-fg/60'],
            ] as const
          ).map(([label, pct, dot]) => (
            <View key={label} className="flex-row items-center gap-1.5">
              <View className={`h-2 w-2 rounded-full ${dot}`} />
              <Text className={`text-xs text-muted ${fontSans}`}>
                {label} <Text className={`text-fg ${fontMono}`}>{Math.round(pct)}%</Text>
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View accessibilityRole="text" accessibilityLiveRegion="polite" className={`rounded-xl border px-3 py-2.5 ${checkBox}`}>
        <Text className={`text-xs leading-relaxed ${checkText} ${fontSans}`}>{checkMsg}</Text>
      </View>
    </Card>
  );

  return (
    <View className="flex-1 bg-ink">
      <GridBackground maskAt="50% 0%" inner="15%" outer="65%" />
      <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-5xl gap-6 px-5 pb-10 pt-8" keyboardShouldPersistTaps="handled">
        <Rise duration={500}>
          <View className="flex-row items-center gap-4 rounded-3xl border border-line bg-surface p-5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={avatarUrl ? 'Trocar foto de perfil' : 'Adicionar foto de perfil'}
              accessibilityState={{ busy: avatarBusy }}
              disabled={avatarBusy}
              onPress={pickAvatar}
              className="relative h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-mint"
            >
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} className="h-14 w-14" resizeMode="cover" accessibilityLabel="Foto de perfil" />
              ) : (
                <Text className={`text-xl font-semibold text-ink ${fontSans}`}>{initial}</Text>
              )}
              {avatarBusy ? (
                <View className="absolute inset-0 items-center justify-center bg-ink/50">
                  <ActivityIndicator color="#fff" />
                </View>
              ) : (
                <View className="absolute bottom-0 right-0 h-5 w-5 items-center justify-center rounded-full border-2 border-surface bg-ink">
                  <CameraIcon size={11} color={MINT} />
                </View>
              )}
            </Pressable>
            <View className="min-w-0 flex-1 gap-0.5">
              <Text accessibilityRole="header" numberOfLines={1} className={`text-xl font-semibold tracking-tight text-fg ${fontSans}`}>
                {account.name ?? 'Sua conta'}
              </Text>
              {account.email ? (
                <Text numberOfLines={1} className={`text-sm text-muted ${fontSans}`}>
                  {account.email}
                </Text>
              ) : null}
              {avatarError ? (
                <Text accessibilityLiveRegion="polite" className={`text-xs text-danger ${fontSans}`}>
                  {avatarError}
                </Text>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sair"
              onPress={() => api.signOut()}
              className="h-9 flex-row items-center gap-2 rounded-xl border border-line px-3 hover:border-danger/40"
            >
              <LogOutIcon color={MUTED} />
              {sm && <Text className={`text-sm text-muted ${fontSans}`}>Sair</Text>}
            </Pressable>
          </View>
        </Rise>

        <View className={md ? 'flex-row items-start gap-6' : 'gap-6'}>
          <View className={`gap-6 ${md ? 'flex-[3]' : ''}`}>
            <Rise duration={500} delay={50}>
              <Card>
                <CardTitle title="Objetivo" subtitle="A IA considera a sua fase ao montar as receitas." />
                {goalCards}
              </Card>
            </Rise>

            <Rise duration={500} delay={100}>
              <Card className="gap-5">
                <CardTitle title="Metas diárias" subtitle="Preencha manualmente ou gere a partir do seu peso." />

                <View className="gap-3 rounded-2xl border border-mint/30 bg-mint-soft p-4">
                  <View className={sm ? 'flex-row items-end gap-3' : 'gap-3'}>
                    <NumberField
                      label="Peso atual"
                      suffix="kg"
                      placeholder="78"
                      value={weight}
                      onChangeText={(t) => {
                        setWeight(t);
                        setWeightError(null);
                      }}
                      onSubmitEditing={suggest}
                      className={sm ? 'flex-1' : undefined}
                    />
                    <NumberField
                      label="Altura"
                      suffix="cm"
                      placeholder="175"
                      value={height}
                      onChangeText={setHeight}
                      className={sm ? 'flex-1' : undefined}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={suggest}
                      className="h-12 flex-row items-center justify-center gap-2 rounded-xl border border-mint/40 px-4 hover:bg-mint"
                    >
                      <SparkIcon size={16} color={MINT} />
                      <Text className={`text-sm font-semibold text-mint ${fontSans}`}>Sugerir metas</Text>
                    </Pressable>
                  </View>
                </View>
                {weightError && <Text className={`-mt-2 text-sm text-danger ${fontSans}`}>{weightError}</Text>}

                {bmi ? (
                  <View accessibilityRole="text" className="flex-row items-center gap-2 rounded-2xl border border-line bg-surface p-4">
                    <Text className={`text-sm text-muted ${fontSans}`}>IMC</Text>
                    <Text className={`text-lg font-semibold ${bmiTone} ${fontMono}`}>{bmi.value.toFixed(1).replace('.', ',')}</Text>
                    <Text className={`text-sm text-muted ${fontSans}`}>·</Text>
                    <Text className={`text-sm font-medium ${bmiTone} ${fontSans}`}>{bmi.label}</Text>
                  </View>
                ) : (
                  <Text className={`text-xs text-muted ${fontSans}`}>Informe peso e altura para ver seu IMC.</Text>
                )}

                <View className="flex-row flex-wrap gap-4">
                  <NumberField label="Calorias diárias" suffix="kcal" big placeholder="2200" value={kcal} onChangeText={setKcal} className="w-full" />
                  <NumberField label="Proteína" suffix="g" placeholder="160" value={protein} onChangeText={setProtein} className={sm ? 'basis-[46%] flex-grow' : 'w-full'} />
                  <NumberField label="Carboidratos" suffix="g" placeholder="240" value={carbs} onChangeText={setCarbs} className={sm ? 'basis-[46%] flex-grow' : 'w-full'} />
                  <NumberField label="Gorduras" suffix="g" placeholder="70" value={fat} onChangeText={setFat} className="w-full" />
                </View>
              </Card>
            </Rise>

            <Rise duration={500} delay={115}>
              <Card>
                <CardTitle title="Acompanhamento de peso" />
                {points.length === 0 ? (
                  <Text className={`text-sm leading-relaxed text-muted ${fontSans}`}>
                    Seu histórico de peso aparece aqui conforme você salva seu peso.
                  </Text>
                ) : (
                  <View className="items-center">
                    <WeightChart points={points} width={chartWidth} />
                  </View>
                )}
                {points.length === 1 && (
                  <Text className={`text-xs leading-relaxed text-muted ${fontSans}`}>Salve seu peso em outro dia para ver a evolução.</Text>
                )}
              </Card>
            </Rise>

            <Rise duration={500} delay={125}>
              <Card>
                <CardTitle title="Restrições alimentares" subtitle="A IA descarta receitas com estes itens. Ex.: lactose, glúten, amendoim." />
                {restrictions.length > 0 && (
                  <View className="flex-row flex-wrap gap-2">
                    {restrictions.map((r) => (
                      <Pressable
                        key={r}
                        accessibilityRole="button"
                        accessibilityLabel={`Remover restrição ${r}`}
                        onPress={() => setRestrictions((prev) => prev.filter((x) => x !== r))}
                        className="flex-row items-center gap-1.5 rounded-full border border-danger/30 bg-danger/10 py-1 pl-3 pr-2"
                      >
                        <Text className={`text-sm text-danger ${fontSans}`}>{r}</Text>
                        <XIcon size={14} color={DANGER} />
                      </Pressable>
                    ))}
                  </View>
                )}
                <View className="flex-row gap-2">
                  <TextInput
                    accessibilityLabel="Nova restrição"
                    placeholder="Adicionar restrição"
                    placeholderTextColor="rgba(138,152,144,0.6)"
                    value={newRestriction}
                    onChangeText={setNewRestriction}
                    onSubmitEditing={addRestriction}
                    returnKeyType="done"
                    className={`h-12 min-w-0 flex-1 rounded-xl border border-line bg-ink/40 px-4 text-fg outline-none focus:border-mint/60 ${fontSans}`}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Adicionar restrição"
                    onPress={addRestriction}
                    className="h-12 w-12 items-center justify-center rounded-xl border border-mint/40 bg-mint-soft"
                  >
                    <PlusIcon color={MINT} />
                  </Pressable>
                </View>
              </Card>
            </Rise>
          </View>

          <Rise duration={500} delay={150} className={md ? 'flex-[2]' : undefined}>
            {summary}
          </Rise>
        </View>

        <Rise duration={500} delay={200} className={sm ? 'flex-row items-center justify-end gap-3' : 'gap-3'}>
          <View className={sm ? 'mr-auto flex-1' : ''} accessibilityLiveRegion="polite">
            {errors.map((e) => (
              <Text key={e} className={`text-sm text-danger ${fontSans}`}>
                {e}
              </Text>
            ))}
            {status && <Text className={`text-sm text-mint ${fontSans}`}>{status}</Text>}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: saving, busy: saving }}
            disabled={saving}
            onPress={onSave}
            className="h-12 flex-row items-center justify-center gap-2 rounded-2xl bg-mint px-6 active:opacity-90"
            style={GLOW}
          >
            {saving && <ActivityIndicator color={INK} />}
            <Text className={`font-semibold text-ink ${fontSans}`}>{saving ? 'Salvando…' : 'Salvar perfil'}</Text>
          </Pressable>
        </Rise>
      </ScrollView>
    </View>
  );
}
