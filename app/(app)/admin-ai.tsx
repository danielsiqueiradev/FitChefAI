import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { GLOW, GridBackground, Rise } from '../../src/components/motion';
import { SparkIcon } from '../../src/components/icons';
import { fontMono, fontSans } from '../../src/theme/fonts';
import {
  getAiUsage,
  getLlmStatus,
  isCurrentUserAdmin,
  resetLlmSettings,
  saveAlertEmail,
  saveLlmSettings,
  saveModelLimits,
  testLlmSettings,
  type AdminResult,
  type LlmSettingsInput,
  type LlmStatus,
  type ModelUsage,
  type UsageDashboard,
} from '../../src/services/admin';

const INK = '#070B09';
const MINT = '#34E5A0';

type Feedback = { kind: 'ok' | 'error'; text: string } | null;
type Busy = null | 'test' | 'save' | 'reset';

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={`gap-4 rounded-3xl border border-line bg-surface p-5 md:p-6 ${className ?? ''}`}>{children}</View>;
}

function Label({ children }: { children: string }) {
  return <Text className={`text-sm font-medium text-fg/80 ${fontSans}`}>{children}</Text>;
}

/** Campo de texto no tema escuro. */
function Input(props: React.ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      placeholderTextColor="rgba(138,152,144,0.6)"
      {...props}
      className={`h-12 rounded-xl border border-line bg-ink/40 px-4 text-fg outline-none focus:border-mint/60 ${fontSans} ${props.className ?? ''}`}
    />
  );
}

export default function AdminAiScreen() {
  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [status, setStatus] = useState<LlmStatus | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [fallback, setFallback] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  function fill(s: LlmStatus) {
    setStatus(s);
    setModel(s.model ?? '');
    setFallback(s.fallback_models.join(', '));
    setApiUrl(s.api_url ?? '');
  }

  useEffect(() => {
    (async () => {
      const admin = await isCurrentUserAdmin();
      setAllowed(admin);
      if (admin) {
        const r = await getLlmStatus();
        if (r.ok) fill(r.value);
        else setFeedback({ kind: 'error', text: r.message });
      }
      setLoading(false);
    })();
  }, []);

  function input(): LlmSettingsInput {
    return {
      api_key: apiKey.trim() || undefined,
      model: model.trim() || undefined,
      api_url: apiUrl.trim() || undefined,
      fallback_models: fallback
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean),
    };
  }

  async function run(kind: Exclude<Busy, null>, action: () => Promise<AdminResult<LlmStatus>>, okText: string) {
    setBusy(kind);
    setFeedback(null);
    const r = await action();
    setBusy(null);
    if (!r.ok) {
      setFeedback({ kind: 'error', text: r.message });
      return;
    }
    if (kind !== 'test') {
      fill(r.value);
      setApiKey('');
    }
    setFeedback({ kind: 'ok', text: okText });
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-ink">
        <ActivityIndicator color={MINT} />
      </View>
    );
  }

  if (!allowed) {
    return (
      <View className="flex-1 items-center justify-center gap-2 bg-ink p-6">
        <Text accessibilityRole="header" className={`text-lg font-semibold text-fg ${fontSans}`}>
          Acesso restrito
        </Text>
        <Text className={`text-center text-sm text-muted ${fontSans}`}>Apenas o administrador pode configurar a IA.</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-ink">
      <GridBackground maskAt="50% 0%" inner="15%" outer="65%" />
      <ScrollView className="flex-1" contentContainerClassName="mx-auto w-full max-w-5xl gap-6 px-5 pb-10 pt-8" keyboardShouldPersistTaps="handled">
        <Rise duration={500} className="gap-2">
          <View className="flex-row items-center gap-2">
            <View className="h-9 w-9 items-center justify-center rounded-xl bg-mint-soft">
              <SparkIcon size={18} color={MINT} strokeWidth={2} />
            </View>
            <Text accessibilityRole="header" className={`text-3xl font-semibold tracking-tight text-fg md:text-4xl ${fontSans}`}>
              Chave da IA
            </Text>
          </View>
          <Text className={`text-muted ${fontSans}`}>Defina a chave do Gemini, os modelos e acompanhe o uso diário.</Text>
        </Rise>

        <Rise duration={500} delay={50}>
          <Card>
            {status && (
              <View className="gap-1 rounded-2xl border border-line bg-ink/40 p-4">
                <Text className={`text-xs font-semibold uppercase tracking-wider text-muted ${fontSans}`}>Em uso agora</Text>
                <Text className={`text-sm text-fg ${fontSans}`}>
                  Chave: <Text className={fontMono}>{status.key_hint ?? 'não configurada'}</Text>
                </Text>
                <Text className={`text-sm text-fg ${fontSans}`}>
                  Modelo: <Text className={fontMono}>{status.model ?? '—'}</Text>
                </Text>
                <Text className={`text-sm text-fg ${fontSans}`}>
                  Reserva: <Text className={fontMono}>{status.fallback_models.length > 0 ? status.fallback_models.join(', ') : 'nenhum'}</Text>
                </Text>
                <Text className={`text-xs text-muted ${fontSans}`}>
                  Origem: {status.source === 'database' ? 'definida por esta tela' : 'segredos do Supabase'}
                  {status.updated_at ? ` · atualizada em ${new Date(status.updated_at).toLocaleString('pt-BR')}` : ''}
                </Text>
              </View>
            )}

            <View className="gap-2">
              <Label>Nova chave da API do Gemini</Label>
              <Input
                placeholder="Cole aqui (deixe vazio para manter a atual)"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                value={apiKey}
                onChangeText={setApiKey}
              />
              <Text className={`text-xs text-muted ${fontSans}`}>
                Gere em aistudio.google.com/apikey. A chave fica só no servidor e não pode ser lida de volta.
              </Text>
            </View>

            <View className="gap-2">
              <Label>Modelo</Label>
              <Input placeholder="gemini-3.5-flash-lite" autoCapitalize="none" autoCorrect={false} value={model} onChangeText={setModel} />
            </View>

            <View className="gap-2">
              <Label>Modelos reserva (separados por vírgula)</Label>
              <Input placeholder="gemini-3.5-flash" autoCapitalize="none" autoCorrect={false} value={fallback} onChangeText={setFallback} />
            </View>

            <View className="gap-2">
              <Label>Endpoint</Label>
              <Input autoCapitalize="none" autoCorrect={false} value={apiUrl} onChangeText={setApiUrl} />
            </View>

            {feedback && (
              <View
                accessibilityLiveRegion="polite"
                className={`rounded-2xl border p-3 ${feedback.kind === 'ok' ? 'border-mint/40 bg-mint-soft' : 'border-danger/40 bg-danger/10'}`}
              >
                <Text className={`${feedback.kind === 'ok' ? 'text-mint' : 'text-danger'} ${fontSans}`}>{feedback.text}</Text>
              </View>
            )}

            <View className="flex-row gap-2">
              <Pressable
                accessibilityRole="button"
                className="h-12 flex-1 items-center justify-center rounded-2xl border border-line active:opacity-90"
                disabled={busy !== null}
                onPress={() => run('test', () => testLlmSettings(input()), 'Conexão OK: a IA respondeu. Clique em Salvar para usar.')}
              >
                {busy === 'test' ? (
                  <ActivityIndicator color={MINT} />
                ) : (
                  <Text className={`font-semibold text-fg ${fontSans}`}>Testar</Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-mint active:opacity-90"
                style={GLOW}
                disabled={busy !== null}
                onPress={() => run('save', () => saveLlmSettings(input()), 'Configuração salva e já em uso.')}
              >
                {busy === 'save' && <ActivityIndicator color={INK} />}
                <Text className={`font-semibold text-ink ${fontSans}`}>{busy === 'save' ? 'Salvando…' : 'Testar e salvar'}</Text>
              </Pressable>
            </View>

            {status?.source === 'database' && (
              <Pressable
                accessibilityRole="button"
                className="h-10 items-center justify-center"
                disabled={busy !== null}
                onPress={() => run('reset', resetLlmSettings, 'Voltou a usar a configuração dos segredos do Supabase.')}
              >
                <Text className={`text-sm text-danger ${fontSans}`}>
                  {busy === 'reset' ? 'Restaurando…' : 'Restaurar configuração original'}
                </Text>
              </Pressable>
            )}
          </Card>
        </Rise>

        <Rise duration={500} delay={100}>
          <UsageSection />
        </Rise>
      </ScrollView>
    </View>
  );
}

const KNOWN_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Cor da barra de uso: verde normal, âmbar com 10% ou menos, vermelho quando zera. */
function barClass(m: ModelUsage): string {
  if (m.remaining === 0) return 'bg-danger';
  if (m.remainingPct !== null && m.remainingPct <= 0.1) return 'bg-warn';
  return 'bg-mint';
}

function ModelCard({ m, onSaved }: { m: ModelUsage; onSaved: () => void }) {
  const [value, setValue] = useState(m.limit !== null ? String(m.limit) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValue(m.limit !== null ? String(m.limit) : '');
  }, [m.limit]);

  async function save() {
    const n = Number(value.trim());
    if (!/^\d+$/.test(value.trim()) || !Number.isInteger(n) || n < 1 || n > 1_000_000) {
      setError('Informe um número inteiro entre 1 e 1.000.000.');
      return;
    }
    setError(null);
    setSaving(true);
    const r = await saveModelLimits({ [m.model]: n });
    setSaving(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    onSaved();
  }

  const hasLimit = m.limit !== null && m.limit > 0;
  const fill = hasLimit ? Math.min(100, Math.round((m.requests / (m.limit as number)) * 100)) : 0;
  const pct = m.remainingPct !== null ? Math.round(m.remainingPct * 100) : null;

  return (
    <View className="gap-2 rounded-2xl border border-line bg-ink/40 p-4">
      <Text className={`font-semibold text-fg ${fontSans}`}>{m.model}</Text>
      <View className="h-2 overflow-hidden rounded-full bg-line">
        <View className={`h-2 ${barClass(m)}`} style={{ width: `${fill}%` }} />
      </View>
      <Text className={`text-sm text-fg/90 ${fontSans}`}>
        {hasLimit
          ? `${m.requests} de ${m.limit} requisições hoje${pct !== null ? ` (${pct}% restante)` : ''}`
          : `${m.requests} requisições hoje · limite não configurado`}
      </Text>
      <Text className={`text-xs text-muted ${fontMono}`}>
        Tokens: {m.promptTokens} de entrada · {m.completionTokens} de saída
      </Text>
      <View className="flex-row items-center gap-2">
        <Input
          className="h-11 flex-1"
          placeholder="Limite diário"
          keyboardType="number-pad"
          value={value}
          onChangeText={setValue}
        />
        <Pressable
          accessibilityRole="button"
          className="h-11 items-center justify-center rounded-xl bg-mint px-4 active:opacity-90"
          disabled={saving}
          onPress={save}
        >
          <Text className={`font-semibold text-ink ${fontSans}`}>{saving ? 'Salvando…' : 'Salvar'}</Text>
        </Pressable>
      </View>
      {error && <Text className={`text-sm text-danger ${fontSans}`}>{error}</Text>}
    </View>
  );
}

function UsageSection() {
  const [usage, setUsage] = useState<UsageDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailOk, setEmailOk] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);

  async function refresh() {
    const r = await getAiUsage();
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setError(null);
    setUsage(r.value);
    setEmail(r.value.alert_email ?? '');
  }

  useEffect(() => {
    refresh();
  }, []);

  async function saveEmail() {
    const v = email.trim();
    if (!EMAIL_RE.test(v)) {
      setEmailError('Informe um email válido.');
      setEmailOk(false);
      return;
    }
    setEmailError(null);
    setSavingEmail(true);
    const r = await saveAlertEmail(v);
    setSavingEmail(false);
    if (!r.ok) {
      setEmailError(r.message);
      setEmailOk(false);
      return;
    }
    setEmailOk(true);
    refresh();
  }

  const today = usage?.today ?? [];
  const missing = KNOWN_MODELS.filter((k) => !today.some((m) => m.model === k)).map<ModelUsage>((model) => ({
    model,
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    limit: null,
    remaining: null,
    remainingPct: null,
  }));
  const models = [...today, ...missing];

  return (
    <Card>
      <View className="gap-1">
        <Text accessibilityRole="header" className={`text-lg font-semibold tracking-tight text-fg ${fontSans}`}>
          Uso da IA
        </Text>
        <Text className={`text-xs text-muted ${fontSans}`}>
          Os números são contados pelo app e podem diferir do Google AI Studio quando a mesma chave é usada fora do app.
        </Text>
      </View>

      {error && (
        <View className="rounded-2xl border border-danger/40 bg-danger/10 p-3">
          <Text className={`text-danger ${fontSans}`}>{error}</Text>
        </View>
      )}
      {!usage && !error && <ActivityIndicator color={MINT} />}

      {usage && (
        <>
          {models.map((m) => (
            <ModelCard key={m.model} m={m} onSaved={refresh} />
          ))}

          <Text className={`text-sm text-muted ${fontSans}`}>
            Próximo reset:{' '}
            <Text className={`text-fg ${fontMono}`}>
              {new Date(usage.resets_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
            </Text>{' '}
            (Brasília)
          </Text>

          <View className="gap-1 rounded-2xl border border-line bg-ink/40 p-4">
            <Text className={`font-semibold text-fg ${fontSans}`}>Últimos 7 dias</Text>
            {usage.last7.length === 0 && <Text className={`text-sm text-muted ${fontSans}`}>Sem uso registrado.</Text>}
            {usage.last7.map((d) => (
              <Text key={d.day} className={`text-sm text-fg/90 ${fontMono}`}>
                {d.day} · {d.requests} requisições · {d.totalTokens} tokens
              </Text>
            ))}
          </View>

          <View className="gap-2">
            <Label>Email de alerta</Label>
            {!usage.email_configured && (
              <Text className={`text-sm text-warn ${fontSans}`}>Alerta por email não configurado</Text>
            )}
            <View className="flex-row items-center gap-2">
              <Input
                className="flex-1"
                placeholder="voce@exemplo.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />
              <Pressable
                accessibilityRole="button"
                className="h-12 items-center justify-center rounded-xl bg-mint px-4 active:opacity-90"
                disabled={savingEmail}
                onPress={saveEmail}
              >
                <Text className={`font-semibold text-ink ${fontSans}`}>{savingEmail ? 'Salvando…' : 'Salvar'}</Text>
              </Pressable>
            </View>
            {emailError && <Text className={`text-sm text-danger ${fontSans}`}>{emailError}</Text>}
            {emailOk && !emailError && <Text className={`text-sm text-mint ${fontSans}`}>Email salvo.</Text>}
          </View>
        </>
      )}
    </Card>
  );
}
