import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SUPPORTED_UNITS, type PantryItem, type Unit } from '../../src/domain';
import {
  displayName,
  expiryBadge,
  filterByName,
  formatExpiry,
  formatQuantity,
  formatQuantityInput,
  itemInitials,
  parseExpiryInput,
  parseQuantity,
} from '../../src/domain/pantry-view';
import { BookIcon, ChevronDownIcon, PencilIcon, PlusIcon, SearchIcon, SparkIcon, TrashIcon, XIcon } from '../../src/components/icons';
import { GLOW, GridBackground, Rise } from '../../src/components/motion';
import {
  createPantryItem,
  deletePantryItem,
  listActivePantry,
  updatePantryItem,
  type PantryResult,
} from '../../src/services/pantry';
import { fontMono, fontSans } from '../../src/theme/fonts';

const INK = '#070B09';
const MINT = '#34E5A0';
const MUTED = '#8A9890';
const DANGER = '#FF7A7A';

type Draft = { name: string; quantity: number; unit: Unit; expires_at: string | null };

/** Operações de dados da tela. A tela real usa o Supabase. */
export interface PantryApi {
  list(): Promise<PantryResult<PantryItem[]>>;
  create(input: Draft): Promise<PantryResult<PantryItem>>;
  update(id: string, input: Draft): Promise<PantryResult<PantryItem>>;
  remove(id: string): Promise<PantryResult<null>>;
}

const supabaseApi: PantryApi = {
  list: listActivePantry,
  create: createPantryItem,
  update: updatePantryItem,
  remove: deletePantryItem,
};

export default function PantryScreen() {
  const { add } = useLocalSearchParams<{ add?: string }>();
  return <PantryView api={supabaseApi} startWithForm={add === '1'} />;
}

function UnitPicker({ value, onChange }: { value: Unit; onChange: (u: Unit) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Unidade: ${value}. Toque para trocar`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        className={`h-12 flex-row items-center justify-between rounded-xl border bg-ink/60 px-3 ${open ? 'border-mint/60' : 'border-line'}`}
      >
        <Text className={`text-fg ${fontSans}`}>{value}</Text>
        <ChevronDownIcon />
      </Pressable>
      {open && (
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
          {SUPPORTED_UNITS.map((u) => (
            <Pressable
              key={u}
              accessibilityRole="radio"
              accessibilityState={{ selected: u === value }}
              onPress={() => {
                onChange(u);
                setOpen(false);
              }}
              className={`rounded-lg border px-3 py-1.5 ${u === value ? 'border-mint/60 bg-mint-soft' : 'border-line'}`}
            >
              <Text className={`text-sm ${u === value ? 'text-mint' : 'text-fg/80'} ${fontSans}`}>{u}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function Input({
  label,
  mono,
  className,
  ...props
}: { label: string; mono?: boolean; className?: string } & ComponentProps<typeof TextInput>) {
  const [focused, setFocused] = useState(false);
  return (
    <View className={`gap-2 ${className ?? ''}`}>
      <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="rgba(138,152,144,0.6)"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className={`h-12 rounded-xl border bg-ink/60 px-4 text-fg outline-none ${focused ? 'border-mint/60' : 'border-line'} ${
          mono ? fontMono : fontSans
        }`}
        {...props}
      />
    </View>
  );
}

function ItemForm({
  editing,
  wide,
  onSubmit,
  onCancel,
}: {
  editing: PantryItem | null;
  wide: boolean;
  onSubmit: (draft: Draft) => Promise<string[] | null>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(editing?.name ?? '');
  const [qty, setQty] = useState(editing ? formatQuantityInput(editing.quantity) : '');
  const [unit, setUnit] = useState<Unit>(editing?.unit ?? 'kg');
  const [expiry, setExpiry] = useState(formatExpiry(editing?.expires_at ?? null));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  async function submit() {
    const local: string[] = [];
    const quantity = parseQuantity(qty);
    const expires = parseExpiryInput(expiry);
    if (!name.trim()) local.push('Informe o nome do ingrediente.');
    if (!(quantity > 0)) local.push('Informe uma quantidade maior que zero.');
    if (expires === 'invalid') local.push('Validade inválida. Use dd/mm/aaaa.');
    if (local.length) {
      setErrors(local);
      return;
    }
    setSaving(true);
    const result = await onSubmit({ name: name.trim(), quantity, unit, expires_at: expires as string | null });
    setSaving(false);
    if (result) setErrors(result);
  }

  return (
    <View
      accessibilityLabel={editing ? `Editar ${editing.name}` : 'Adicionar ingrediente'}
      className="gap-3 rounded-3xl border border-mint/30 bg-mint-soft p-4 md:p-5"
    >
      <View className="flex-row items-center justify-between">
        <Text className={`font-semibold text-fg ${fontSans}`}>{editing ? 'Editar ingrediente' : 'Novo ingrediente'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar formulário" onPress={onCancel} hitSlop={8} className="rounded-lg p-1">
          <XIcon />
        </Pressable>
      </View>

      <View className={wide ? 'flex-row items-start gap-3' : 'gap-3'}>
        <Input
          label="Ingrediente"
          placeholder="Ex.: Ovos"
          maxLength={100}
          value={name}
          onChangeText={setName}
          autoFocus
          returnKeyType="next"
          className={wide ? 'flex-1' : undefined}
        />
        <View className="flex-row gap-3">
          <Input
            label="Quantidade"
            placeholder="1"
            mono
            keyboardType="decimal-pad"
            inputMode="decimal"
            value={qty}
            onChangeText={setQty}
            className="w-28"
          />
          <View className="w-28 gap-2">
            <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>Unidade</Text>
            <UnitPicker value={unit} onChange={setUnit} />
          </View>
        </View>
        <Input
          label="Validade (opcional)"
          placeholder="dd/mm/aaaa"
          mono
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          value={expiry}
          onChangeText={setExpiry}
          onSubmitEditing={submit}
          className={wide ? 'w-40' : undefined}
        />
      </View>

      {errors.length > 0 && (
        <View accessibilityLiveRegion="polite" className="gap-1 rounded-xl border border-danger/40 bg-danger/10 p-3">
          {errors.map((e) => (
            <Text key={e} className={`text-sm text-danger ${fontSans}`}>
              {e}
            </Text>
          ))}
        </View>
      )}

      <View className="flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={onCancel}
          className="h-12 flex-1 items-center justify-center rounded-xl border border-line"
        >
          <Text className={`font-medium text-fg/80 ${fontSans}`}>Cancelar</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saving, busy: saving }}
          disabled={saving}
          onPress={submit}
          className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-mint active:opacity-90"
        >
          {saving && <ActivityIndicator color={INK} />}
          <Text className={`font-semibold text-ink ${fontSans}`}>{saving ? 'Salvando…' : 'Salvar'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ItemCard({
  item,
  today,
  basis,
  onEdit,
  onRemove,
}: {
  item: PantryItem;
  today: Date;
  basis: string;
  onEdit: () => void;
  onRemove: () => Promise<void>;
}) {
  // Remover pede confirmação: o primeiro toque arma, o segundo (em até 4 s) apaga.
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const badge = expiryBadge(item.expires_at, today);
  const near = badge && badge.tone !== 'ok';
  const qty = `${formatQuantity(item.quantity)} ${item.unit}`;

  async function pressRemove() {
    if (!confirming) {
      setConfirming(true);
      timer.current = setTimeout(() => setConfirming(false), 4000);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    setRemoving(true);
    await onRemove();
    setRemoving(false);
    setConfirming(false);
  }

  return (
    <View
      accessibilityLabel={`${item.name}, ${qty}${badge ? `, ${badge.label}` : ''}`}
      className={`${basis} flex-row items-center gap-4 rounded-2xl border p-4 hover:border-mint/30 ${
        badge?.tone === 'expired' ? 'border-danger/40 bg-danger/5' : near ? 'border-warn/40 bg-warn-soft' : 'border-line bg-surface'
      }`}
    >
      <View className="h-11 w-11 items-center justify-center rounded-xl bg-mint-soft">
        <Text className={`text-sm font-semibold text-mint ${fontMono}`}>{itemInitials(item.name)}</Text>
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text numberOfLines={1} className={`font-medium text-fg ${fontSans}`}>
          {displayName(item.name)}
        </Text>
        <View className="flex-row flex-wrap items-center gap-2">
          <View className="rounded-md border border-line px-2 py-0.5">
            <Text className={`text-xs text-fg/80 ${fontMono}`}>{qty}</Text>
          </View>
          {badge && (
            <Text
              className={`text-xs ${badge.tone === 'expired' ? 'text-danger' : badge.tone === 'soon' ? 'text-warn' : 'text-muted'} ${fontSans}`}
            >
              {badge.label}
            </Text>
          )}
        </View>
      </View>
      <View className="flex-row items-center gap-1">
        {confirming ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Cancelar remoção de ${item.name}`}
              onPress={() => setConfirming(false)}
              className="h-9 w-9 items-center justify-center rounded-lg"
            >
              <XIcon />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Confirmar remoção de ${item.name}`}
              disabled={removing}
              onPress={pressRemove}
              className="h-9 flex-row items-center gap-1.5 rounded-lg bg-danger/15 px-2.5"
            >
              {removing ? <ActivityIndicator color={DANGER} size="small" /> : <TrashIcon color={DANGER} />}
              <Text className={`text-xs font-semibold text-danger ${fontSans}`}>Remover</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Editar ${item.name}`}
              onPress={onEdit}
              className="h-9 w-9 items-center justify-center rounded-lg hover:bg-surface"
            >
              <PencilIcon />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remover ${item.name}`}
              onPress={pressRemove}
              className="h-9 w-9 items-center justify-center rounded-lg hover:bg-danger/10"
            >
              <TrashIcon />
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

/** Parte visual da Despensa. Recebe as operações de dados por `api`. */
export function PantryView({ api, startWithForm = false, today = new Date() }: { api: PantryApi; startWithForm?: boolean; today?: Date }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const md = width >= 768;
  const [items, setItems] = useState<PantryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  // null = formulário fechado; 'new' = adicionando; item = editando
  const [form, setForm] = useState<'new' | PantryItem | null>(startWithForm ? 'new' : null);

  const load = useCallback(async () => {
    const r = await api.list();
    if (r.ok) {
      setItems(r.value);
      setError(null);
    } else {
      setItems((prev) => prev ?? []);
      setError(r.errors.join(' '));
    }
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const visible = useMemo(() => filterByName(items ?? [], query), [items, query]);
  const cardBasis = md ? 'basis-[48%] flex-grow min-w-0' : 'w-full';

  async function save(draft: Draft): Promise<string[] | null> {
    const r = form && form !== 'new' ? await api.update(form.id, draft) : await api.create(draft);
    if (!r.ok) return r.errors;
    setForm(null);
    await load();
    return null;
  }

  async function remove(id: string) {
    const r = await api.remove(id);
    if (!r.ok) {
      setError(r.errors.join(' '));
      return;
    }
    if (form && form !== 'new' && form.id === id) setForm(null);
    setItems((prev) => (prev ?? []).filter((i) => i.id !== id));
  }

  const count = items?.length ?? 0;
  const nearCount = (items ?? []).filter((i) => {
    const b = expiryBadge(i.expires_at, today);
    return b !== null && b.tone !== 'ok';
  }).length;

  return (
    <View className="flex-1 bg-ink">
      <GridBackground maskAt="50% 0%" inner="15%" outer="65%" />
      <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-5xl gap-6 px-5 pb-10 pt-8" keyboardShouldPersistTaps="handled">
        <Rise duration={500} className={md ? 'flex-row items-end justify-between gap-5' : 'gap-5'}>
          <View className="gap-2">
            <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg md:text-4xl ${fontSans}`}>
              Sua despensa
            </Text>
            <Text className={`leading-relaxed text-muted ${fontSans}`}>
              <Text className={`text-fg ${fontMono}`}>{count}</Text>{' '}
              {count === 1 ? 'ingrediente pronto' : 'ingredientes prontos'} para a IA usar.
            </Text>
          </View>
          <View className="flex-row flex-wrap gap-2">
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Abrir lista de compras"
              onPress={() => router.navigate('/shopping')}
              className="h-12 flex-row items-center justify-center gap-2 rounded-2xl border border-line px-4 hover:border-mint/40"
            >
              <BookIcon size={18} color={MINT} />
              <Text className={`font-medium text-fg ${fontSans}`}>Lista de compras</Text>
            </Pressable>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Importar nota fiscal do Rio de Janeiro"
              onPress={() => router.navigate('/import-nfce')}
              className="h-12 flex-row items-center justify-center gap-2 rounded-2xl border border-line px-4 hover:border-mint/40"
            >
              <BookIcon size={18} color={MINT} />
              <Text className={`font-medium text-fg ${fontSans}`}>Importar nota (RJ)</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: form === 'new' }}
              onPress={() => setForm((f) => (f === 'new' ? null : 'new'))}
              className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-mint px-5 active:opacity-90"
              style={GLOW}
            >
              <PlusIcon color={INK} />
              <Text className={`font-semibold text-ink ${fontSans}`}>Adicionar item</Text>
            </Pressable>
          </View>
        </Rise>

        {form && (
          <ItemForm
            key={form === 'new' ? 'new' : form.id}
            editing={form === 'new' ? null : form}
            wide={md}
            onSubmit={save}
            onCancel={() => setForm(null)}
          />
        )}

        {error && (
          <View accessibilityLiveRegion="polite" className="rounded-2xl border border-danger/40 bg-danger/10 p-3">
            <Text className={`text-sm text-danger ${fontSans}`}>{error}</Text>
          </View>
        )}

        {nearCount > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${nearCount} ${nearCount === 1 ? 'item vence' : 'itens vencem'} logo. Gerar receita para usar antes que estrague`}
            onPress={() => router.navigate({ pathname: '/recipes', params: { mode: 'expiring', auto: '1' } })}
            className={`gap-3 rounded-3xl border border-warn/40 bg-warn-soft p-4 ${md ? 'flex-row items-center justify-between' : ''}`}
          >
            <View className={`gap-0.5 ${md ? 'flex-1' : ''}`}>
              <Text className={`font-semibold text-warn ${fontSans}`}>
                {nearCount} {nearCount === 1 ? 'item vence' : 'itens vencem'} em até 3 dias
              </Text>
              <Text className={`text-sm text-fg/80 ${fontSans}`}>Um toque e a IA monta uma receita para zerar esses itens.</Text>
            </View>
            <View className="h-11 flex-row items-center justify-center gap-2 rounded-xl bg-warn px-4">
              <SparkIcon size={16} color={INK} />
              <Text className={`font-semibold text-ink ${fontSans}`}>Usar antes que estrague</Text>
            </View>
          </Pressable>
        )}

        <Rise duration={500} delay={50}>
          <View
            className={`flex-row items-center gap-3 rounded-2xl border bg-surface px-4 ${searchFocused ? 'border-mint/60' : 'border-line'}`}
          >
            <SearchIcon color={searchFocused ? MINT : MUTED} />
            <TextInput
              accessibilityLabel="Buscar ingrediente"
              placeholder="Buscar ingrediente"
              placeholderTextColor="rgba(138,152,144,0.6)"
              value={query}
              onChangeText={setQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              inputMode="search"
              autoCorrect={false}
              className={`h-12 flex-1 text-fg outline-none ${fontSans}`}
            />
            {query !== '' && (
              <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setQuery('')} hitSlop={8}>
                <XIcon />
              </Pressable>
            )}
          </View>
        </Rise>

        <Rise duration={500} delay={100}>
          {items === null ? (
            <View className="items-center py-10">
              <ActivityIndicator color={MINT} />
            </View>
          ) : visible.length > 0 ? (
            <View className="flex-row flex-wrap gap-3" accessibilityLabel="Itens da despensa">
              {visible.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  today={today}
                  basis={cardBasis}
                  onEdit={() => setForm(item)}
                  onRemove={() => remove(item.id)}
                />
              ))}
            </View>
          ) : (
            <View className="rounded-2xl border border-dashed border-line p-8">
              <Text className={`text-center text-sm text-muted ${fontSans}`}>
                {count === 0 ? 'Sua despensa está vazia. Adicione o primeiro ingrediente.' : 'Nenhum ingrediente encontrado.'}
              </Text>
            </View>
          )}
        </Rise>

        {count > 0 && (
          <Rise duration={500} delay={150}>
            <View className={`gap-4 rounded-3xl border border-line bg-surface p-5 md:p-6 ${md ? 'flex-row items-center justify-between' : ''}`}>
              <View className={`gap-1 ${md ? 'flex-1' : ''}`}>
                <Text className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>Pronto para cozinhar?</Text>
                <Text className={`text-sm leading-relaxed text-muted ${fontSans}`}>
                  A IA monta receitas com esses ingredientes e considera suas metas de macros.
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.navigate({ pathname: '/recipes', params: { generate: '1' } })}
                className="h-12 flex-row items-center justify-center gap-2 rounded-2xl border border-mint/40 bg-mint-soft px-5 hover:bg-mint"
              >
                <SparkIcon color={MINT} />
                <Text className={`font-semibold text-mint ${fontSans}`}>Gerar receita</Text>
              </Pressable>
            </View>
          </Rise>
        )}
      </ScrollView>
    </View>
  );
}
