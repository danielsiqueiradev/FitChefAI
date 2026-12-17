import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { NoticeDialog, useNotice } from '../../src/components/NoticeDialog';
import { noticeFor, type NoticeAction } from '../../src/domain/notices';
import { signOut } from '../../src/services/auth';
import { SHOPPING_NAME_MAX, type ShoppingItem } from '../../src/domain/shopping';
import { formatQuantity } from '../../src/domain/pantry-view';
import { CheckIcon, PantryIcon, PlusIcon, TrashIcon } from '../../src/components/icons';
import { GLOW, GridBackground, Rise } from '../../src/components/motion';
import {
  addShoppingItems,
  listShopping,
  moveCheckedToPantry,
  removeShoppingItem,
  setChecked,
  shoppingErrorCode,
} from '../../src/services/shopping';
import { fontMono, fontSans } from '../../src/theme/fonts';

const INK = '#070B09';
const MINT = '#34E5A0';

export interface ShoppingApi {
  list(): Promise<ShoppingItem[]>;
  add(name: string): Promise<ShoppingItem[]>;
  check(id: string, checked: boolean): Promise<void>;
  remove(id: string): Promise<void>;
  moveToPantry(items: ShoppingItem[]): Promise<{ moved: number; failed: string[] }>;
}

const supabaseApi: ShoppingApi = {
  list: listShopping,
  add: (name) => addShoppingItems([{ name, quantity: null, unit: null, recipe_id: null }]),
  check: setChecked,
  remove: removeShoppingItem,
  moveToPantry: moveCheckedToPantry,
};

export default function ShoppingScreen() {
  return <ShoppingView api={supabaseApi} />;
}

/** Lista de compras: marque o que comprou e guarde tudo na despensa de uma vez. */
export function ShoppingView({ api }: { api: ShoppingApi }) {
  const router = useRouter();
  const [items, setItems] = useState<ShoppingItem[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const { notice, show, close } = useNotice();
  const lastOp = useRef<(() => void) | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api.list());
    } catch (e) {
      setItems((p) => p ?? []);
      lastOp.current = () => void load();
      show(noticeFor('shopping', shoppingErrorCode(e)));
    }
  }, [api, show]);

  function handleAction(action: NoticeAction) {
    close();
    switch (action.kind) {
      case 'retry': {
        const op = lastOp.current;
        lastOp.current = null;
        op?.();
        break;
      }
      case 'navigate':
        router.navigate({ pathname: action.href, params: action.params } as never);
        break;
      case 'signOut':
        signOut()
          .catch(() => undefined)
          .finally(() => router.replace('/login'));
        break;
      default:
        break;
    }
  }

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function add() {
    const n = name.trim();
    if (!n) return;
    setName('');
    void addNamed(n);
  }

  async function addNamed(n: string) {
    try {
      const added = await api.add(n.slice(0, SHOPPING_NAME_MAX));
      setItems((p) => [...(p ?? []).filter((i) => !i.checked), ...added, ...(p ?? []).filter((i) => i.checked)]);
    } catch (e) {
      lastOp.current = () => void addNamed(n);
      show(noticeFor('shopping', shoppingErrorCode(e)));
    }
  }

  async function toggle(it: ShoppingItem) {
    setItems((p) => (p ?? []).map((i) => (i.id === it.id ? { ...i, checked: !i.checked } : i)));
    try {
      await api.check(it.id, !it.checked);
    } catch (e) {
      setItems((p) => (p ?? []).map((i) => (i.id === it.id ? { ...i, checked: it.checked } : i)));
      lastOp.current = () => void toggle(it);
      show(noticeFor('shopping', shoppingErrorCode(e)));
    }
  }

  async function remove(it: ShoppingItem) {
    setItems((p) => (p ?? []).filter((i) => i.id !== it.id));
    try {
      await api.remove(it.id);
    } catch (e) {
      load();
      lastOp.current = () => void remove(it);
      show(noticeFor('shopping', shoppingErrorCode(e)));
    }
  }

  async function store() {
    if (!items) return;
    setBusy(true);
    setMsg(null);
    let r: { moved: number; failed: string[] };
    try {
      r = await api.moveToPantry(items);
    } catch (e) {
      setBusy(false);
      lastOp.current = () => void store();
      show(noticeFor('shopping', shoppingErrorCode(e)));
      return;
    }
    setBusy(false);
    await load();
    setMsg(
      r.failed.length === 0
        ? { ok: true, text: `${r.moved} ${r.moved === 1 ? 'item guardado' : 'itens guardados'} na despensa.` }
        : { ok: false, text: `Não deu para guardar: ${r.failed.join(', ')}. Tente de novo.` },
    );
  }

  const pending = (items ?? []).filter((i) => !i.checked);
  const checked = (items ?? []).filter((i) => i.checked);

  const row = (it: ShoppingItem) => (
    <View key={it.id} className={`flex-row items-center gap-3 rounded-2xl border p-3 ${it.checked ? 'border-mint/30 bg-mint-soft' : 'border-line bg-surface'}`}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: it.checked }}
        accessibilityLabel={`${it.checked ? 'Desmarcar' : 'Marcar como comprado'}: ${it.name}`}
        onPress={() => toggle(it)}
        className="min-w-0 flex-1 flex-row items-center gap-3 py-1"
      >
        <View className={`h-7 w-7 items-center justify-center rounded-lg border ${it.checked ? 'border-mint bg-mint' : 'border-line'}`}>
          {it.checked && <CheckIcon size={16} color={INK} />}
        </View>
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className={`text-base ${it.checked ? 'text-muted line-through' : 'text-fg'} ${fontSans}`}>
            {it.name}
          </Text>
          {it.quantity && it.unit ? (
            <Text className={`text-xs text-muted ${fontMono}`}>
              {formatQuantity(it.quantity)} {it.unit}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remover ${it.name} da lista`} onPress={() => remove(it)} className="h-9 w-9 items-center justify-center rounded-lg">
        <TrashIcon />
      </Pressable>
    </View>
  );

  return (
    <View className="flex-1 bg-ink">
      <GridBackground maskAt="50% 0%" inner="15%" outer="65%" />
      <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-3xl gap-6 px-5 pb-10 pt-8" keyboardShouldPersistTaps="handled">
        <Rise duration={500} className="gap-2">
          <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg md:text-4xl ${fontSans}`}>
            Lista de compras
          </Text>
          <Text className={`leading-relaxed text-muted ${fontSans}`}>
            Marque o que comprou e guarde tudo na despensa de uma vez.
          </Text>
        </Rise>

        <View className="flex-row gap-2">
          <TextInput
            accessibilityLabel="Novo item da lista"
            placeholder="Adicionar item (ex.: queijo, ovos)"
            placeholderTextColor="rgba(138,152,144,0.6)"
            value={name}
            onChangeText={setName}
            onSubmitEditing={add}
            maxLength={SHOPPING_NAME_MAX}
            returnKeyType="done"
            className={`h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 text-fg outline-none focus:border-mint/60 ${fontSans}`}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Adicionar à lista" onPress={add} className="h-12 w-12 items-center justify-center rounded-xl bg-mint">
            <PlusIcon color={INK} />
          </Pressable>
        </View>

        {msg && (
          <View accessibilityLiveRegion="polite" className={`rounded-2xl border p-3 ${msg.ok ? 'border-mint/30 bg-mint-soft' : 'border-danger/40 bg-danger/10'}`}>
            <Text className={`text-sm ${msg.ok ? 'text-mint' : 'text-danger'} ${fontSans}`}>{msg.text}</Text>
          </View>
        )}

        {items === null ? (
          <ActivityIndicator color={MINT} />
        ) : items.length === 0 ? (
          <View className="gap-3 rounded-2xl border border-dashed border-line p-8">
            <Text className={`text-center text-sm text-muted ${fontSans}`}>
              Sua lista está vazia. Nas receitas do Modo Quase, toque em "Jogar o que falta na lista".
            </Text>
            <Pressable accessibilityRole="link" onPress={() => router.navigate({ pathname: '/recipes', params: { generate: '1' } })} className="self-center">
              <Text className={`text-sm font-semibold text-mint ${fontSans}`}>Gerar receitas</Text>
            </Pressable>
          </View>
        ) : (
          <View className="gap-6">
            {pending.length > 0 && (
              <View className="gap-2">
                <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>Para comprar ({pending.length})</Text>
                {pending.map(row)}
              </View>
            )}
            {checked.length > 0 && (
              <View className="gap-2">
                <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>No carrinho ({checked.length})</Text>
                {checked.map(row)}
              </View>
            )}
          </View>
        )}

        {checked.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Cria os itens marcados na despensa e tira da lista"
            disabled={busy}
            onPress={store}
            className="h-12 flex-row items-center justify-center gap-2 rounded-2xl bg-mint px-6 active:opacity-90"
            style={GLOW}
          >
            {busy ? <ActivityIndicator color={INK} /> : <PantryIcon size={18} color={INK} />}
            <Text className={`font-semibold text-ink ${fontSans}`}>
              {busy ? 'Guardando…' : `Guardar ${checked.length} na despensa`}
            </Text>
          </Pressable>
        )}
        {checked.length > 0 && (
          <Text className={`-mt-3 text-center text-xs text-muted ${fontSans}`}>
            Itens sem quantidade entram como 1 un. Ajuste e coloque a validade na Despensa depois.
          </Text>
        )}
      </ScrollView>
      <NoticeDialog notice={notice} onClose={close} onAction={handleAction} />
    </View>
  );
}
