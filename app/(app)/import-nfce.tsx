import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { NoticeDialog, useNotice } from '../../src/components/NoticeDialog';
import { XIcon } from '../../src/components/icons';
import { SUPPORTED_UNITS, validatePantryInput, type Unit } from '../../src/domain';
import { noticeFor, type NoticeAction } from '../../src/domain/notices';
import { formatQuantityInput, parseExpiryInput, parseQuantity } from '../../src/domain/pantry-view';
import { signOut } from '../../src/services/auth';
import { importNfce, type NfceErrorCode } from '../../src/services/nfce';
import { createPantryItem } from '../../src/services/pantry';
import { fontMono, fontSans } from '../../src/theme/fonts';

const INK = '#070B09';
const MINT = '#34E5A0';

interface Row {
  key: number;
  name: string;
  quantity: string;
  unit: Unit;
  expiry: string;
  errors: string[];
}

function toUnit(u: string): Unit {
  return (SUPPORTED_UNITS as readonly string[]).includes(u) ? (u as Unit) : 'un';
}

export default function ImportNfceScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const { notice, show, close } = useNotice();
  const scanned = useRef(false);
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [already, setAlready] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  async function onScan(data: string) {
    if (scanned.current) return;
    scanned.current = true;
    setLoading(true);
    let r;
    try {
      r = await importNfce(data);
    } catch {
      r = { ok: false as const, code: 'unknown' as NfceErrorCode, message: '' };
    }
    setLoading(false);
    if (!r.ok) {
      show(noticeFor('nfce', r.code));
      return; // scanned continua true até o usuário fechar o aviso e tentar de novo
    }
    setAlready(r.alreadyImported);
    setRows(
      r.items.map((i, idx) => ({
        key: idx,
        name: i.name,
        quantity: formatQuantityInput(i.quantity),
        unit: toUnit(i.unit),
        expiry: '',
        errors: [],
      })),
    );
  }

  function rescan() {
    scanned.current = false;
    setRows(null);
    setSavedCount(null);
  }

  function handleAction(action: NoticeAction) {
    close();
    switch (action.kind) {
      case 'retry':
        scanned.current = false;
        break;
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

  function closeNotice() {
    close();
    scanned.current = false;
  }

  function patch(key: number, p: Partial<Row>) {
    setRows((rs) => (rs ?? []).map((r) => (r.key === key ? { ...r, ...p, errors: [] } : r)));
  }

  async function save() {
    if (!rows || saving) return;
    setSaving(true);
    const remaining: Row[] = [];
    let ok = 0;
    for (const row of rows) {
      const expires = parseExpiryInput(row.expiry);
      const errors: string[] = [];
      if (expires === 'invalid') errors.push('Validade inválida. Use dd/mm/aaaa.');
      const input = { name: row.name.trim(), quantity: parseQuantity(row.quantity), unit: row.unit, expires_at: expires === 'invalid' ? null : expires };
      const v = validatePantryInput(input);
      if (!v.ok) errors.push(...v.errors);
      if (errors.length === 0) {
        const r = await createPantryItem(input);
        if (r.ok) {
          ok += 1;
          continue;
        }
        errors.push(...r.errors);
      }
      remaining.push({ ...row, errors });
    }
    setSaving(false);
    setSavedCount((c) => (c ?? 0) + ok);
    setRows(remaining);
  }

  if (!permission) {
    return (
      <View className="flex-1 items-center justify-center bg-ink">
        <ActivityIndicator color={MINT} />
      </View>
    );
  }

  // Resultado do salvamento: tudo salvo.
  if (rows && rows.length === 0 && savedCount !== null) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-ink px-6">
        <Text accessibilityRole="header" className={`text-2xl font-semibold text-fg ${fontSans}`}>
          {savedCount === 1 ? '1 item salvo na despensa' : `${savedCount} itens salvos na despensa`}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.navigate('/pantry')}
          className="h-12 items-center justify-center rounded-2xl bg-mint px-6"
        >
          <Text className={`font-semibold text-ink ${fontSans}`}>Ver despensa</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={rescan} className="h-12 items-center justify-center rounded-2xl border border-line px-6">
          <Text className={`font-medium text-fg ${fontSans}`}>Importar outra nota</Text>
        </Pressable>
      </View>
    );
  }

  if (rows) {
    const failed = rows.filter((r) => r.errors.length > 0).length;
    return (
      <View className="flex-1 bg-ink">
        <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-3xl gap-4 px-5 pb-10 pt-6" keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" className={`text-2xl font-semibold text-fg ${fontSans}`}>
            Revise os itens
          </Text>
          <Text className={`text-sm text-muted ${fontSans}`}>Corrija nomes, quantidades e unidades, ou remova o que não quiser, antes de salvar.</Text>
          {already && (
            <View accessibilityLiveRegion="polite" className="rounded-2xl border border-warn/40 bg-warn-soft p-3">
              <Text className={`text-sm text-warn ${fontSans}`}>Você já importou essa nota. Você ainda pode salvar os itens de novo.</Text>
            </View>
          )}
          {failed > 0 && (
            <View accessibilityLiveRegion="polite" className="rounded-2xl border border-danger/40 bg-danger/10 p-3">
              <Text className={`text-sm text-danger ${fontSans}`}>
                {failed === 1 ? '1 item não foi salvo. Corrija e tente de novo.' : `${failed} itens não foram salvos. Corrija e tente de novo.`}
              </Text>
            </View>
          )}
          {rows.map((row) => (
            <View
              key={row.key}
              className={`gap-3 rounded-2xl border p-4 ${row.errors.length ? 'border-danger/60 bg-danger/5' : 'border-line bg-surface'}`}
            >
              <View className="flex-row items-center gap-2">
                <TextInput
                  accessibilityLabel="Nome do item"
                  value={row.name}
                  onChangeText={(t) => patch(row.key, { name: t })}
                  maxLength={100}
                  placeholderTextColor="rgba(138,152,144,0.6)"
                  className={`h-11 flex-1 rounded-xl border border-line bg-ink/60 px-3 text-fg outline-none ${fontSans}`}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remover ${row.name}`}
                  onPress={() => setRows((rs) => (rs ?? []).filter((r) => r.key !== row.key))}
                  className="h-11 w-11 items-center justify-center rounded-xl"
                >
                  <XIcon />
                </Pressable>
              </View>
              <View className="flex-row gap-2">
                <TextInput
                  accessibilityLabel="Quantidade"
                  value={row.quantity}
                  onChangeText={(t) => patch(row.key, { quantity: t })}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  className={`h-11 w-24 rounded-xl border border-line bg-ink/60 px-3 text-fg outline-none ${fontMono}`}
                />
                <TextInput
                  accessibilityLabel="Validade (opcional)"
                  placeholder="dd/mm/aaaa"
                  placeholderTextColor="rgba(138,152,144,0.6)"
                  value={row.expiry}
                  onChangeText={(t) => patch(row.key, { expiry: t })}
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                  className={`h-11 flex-1 rounded-xl border border-line bg-ink/60 px-3 text-fg outline-none ${fontMono}`}
                />
              </View>
              <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
                {SUPPORTED_UNITS.map((u) => (
                  <Pressable
                    key={u}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: u === row.unit }}
                    onPress={() => patch(row.key, { unit: u })}
                    className={`rounded-lg border px-3 py-1.5 ${u === row.unit ? 'border-mint/60 bg-mint-soft' : 'border-line'}`}
                  >
                    <Text className={`text-sm ${u === row.unit ? 'text-mint' : 'text-fg/80'} ${fontSans}`}>{u}</Text>
                  </Pressable>
                ))}
              </View>
              {row.errors.map((e) => (
                <Text key={e} className={`text-sm text-danger ${fontSans}`}>
                  {e}
                </Text>
              ))}
            </View>
          ))}
          {rows.length === 0 && <Text className={`text-center text-sm text-muted ${fontSans}`}>Nenhum item para salvar.</Text>}
          <View className="flex-row gap-2">
            <Pressable accessibilityRole="button" onPress={rescan} className="h-12 flex-1 items-center justify-center rounded-xl border border-line">
              <Text className={`font-medium text-fg/80 ${fontSans}`}>Ler outro QR</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving || rows.length === 0, busy: saving }}
              disabled={saving || rows.length === 0}
              onPress={save}
              className={`h-12 flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-mint active:opacity-90 ${rows.length === 0 ? 'opacity-50' : ''}`}
            >
              {saving && <ActivityIndicator color={INK} />}
              <Text className={`font-semibold text-ink ${fontSans}`}>{saving ? 'Salvando…' : 'Salvar na despensa'}</Text>
            </Pressable>
          </View>
        </ScrollView>
        <NoticeDialog notice={notice} onClose={closeNotice} onAction={handleAction} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-ink px-6">
        <Text accessibilityRole="header" className={`text-center text-xl font-semibold text-fg ${fontSans}`}>
          Precisamos da câmera
        </Text>
        <Text className={`text-center text-sm leading-relaxed text-muted ${fontSans}`}>
          Usamos a câmera só para ler o QR Code da nota fiscal (NFC-e do Rio de Janeiro).
        </Text>
        {permission.canAskAgain ? (
          <Pressable accessibilityRole="button" onPress={() => requestPermission()} className="h-12 items-center justify-center rounded-2xl bg-mint px-6">
            <Text className={`font-semibold text-ink ${fontSans}`}>Permitir câmera</Text>
          </Pressable>
        ) : (
          <>
            <Text className={`text-center text-sm text-danger ${fontSans}`}>
              A permissão foi negada. Ative a câmera nas configurações do aparelho.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => Linking.openSettings()} className="h-12 items-center justify-center rounded-2xl bg-mint px-6">
              <Text className={`font-semibold text-ink ${fontSans}`}>Abrir configurações</Text>
            </Pressable>
          </>
        )}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-ink">
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          void onScan(data);
        }}
      />
      <View pointerEvents="none" className="absolute inset-x-0 top-6 items-center gap-2 px-6">
        <Text className={`rounded-xl bg-ink/80 px-4 py-2 text-center text-sm text-fg ${fontSans}`}>Aponte para o QR Code da nota fiscal</Text>
        {Platform.OS === 'web' && (
          <Text className={`max-w-sm rounded-xl bg-warn-soft px-4 py-2 text-center text-xs text-warn ${fontSans}`}>
            A leitura da nota funciona melhor pelo aplicativo. No navegador, a Sefaz pode bloquear a consulta.
          </Text>
        )}
      </View>
      {loading && (
        <View className="absolute inset-0 items-center justify-center gap-3 bg-ink/80">
          <ActivityIndicator color={MINT} size="large" />
          <Text className={`text-fg ${fontSans}`}>Lendo a nota…</Text>
        </View>
      )}
      <NoticeDialog notice={notice} onClose={closeNotice} onAction={handleAction} />
    </View>
  );
}
