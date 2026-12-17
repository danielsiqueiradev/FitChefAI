import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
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

type Feedback = { kind: 'ok' | 'error'; text: string } | null;
type Busy = null | 'test' | 'save' | 'reset';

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
      <View className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator />
      </View>
    );
  }

  if (!allowed) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-6">
        <Text className="text-lg font-semibold">Acesso restrito</Text>
        <Text className="mt-2 text-center text-gray-600">Apenas o administrador pode configurar a IA.</Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-4 gap-4">
      <Text className="text-xl font-bold">Configurar IA</Text>

      {status && (
        <View className="gap-1 rounded-lg bg-gray-50 p-3">
          <Text className="font-semibold">Em uso agora</Text>
          <Text>Chave: {status.key_hint ?? 'não configurada'}</Text>
          <Text>Modelo: {status.model ?? '—'}</Text>
          <Text>Reserva: {status.fallback_models.length > 0 ? status.fallback_models.join(', ') : 'nenhum'}</Text>
          <Text className="text-sm text-gray-600">
            Origem: {status.source === 'database' ? 'definida por esta tela' : 'segredos do Supabase'}
            {status.updated_at ? ` · atualizada em ${new Date(status.updated_at).toLocaleString('pt-BR')}` : ''}
          </Text>
        </View>
      )}

      <View className="gap-1">
        <Text className="font-semibold">Nova chave da API do Gemini</Text>
        <TextInput
          className="rounded-lg border border-gray-300 px-3 py-2"
          placeholder="Cole aqui (deixe vazio para manter a atual)"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          value={apiKey}
          onChangeText={setApiKey}
        />
        <Text className="text-xs text-gray-500">
          Gere em aistudio.google.com/apikey. A chave fica só no servidor e não pode ser lida de volta.
        </Text>
      </View>

      <View className="gap-1">
        <Text className="font-semibold">Modelo</Text>
        <TextInput
          className="rounded-lg border border-gray-300 px-3 py-2"
          placeholder="gemini-3.5-flash-lite"
          autoCapitalize="none"
          autoCorrect={false}
          value={model}
          onChangeText={setModel}
        />
      </View>

      <View className="gap-1">
        <Text className="font-semibold">Modelos reserva (separados por vírgula)</Text>
        <TextInput
          className="rounded-lg border border-gray-300 px-3 py-2"
          placeholder="gemini-3.5-flash"
          autoCapitalize="none"
          autoCorrect={false}
          value={fallback}
          onChangeText={setFallback}
        />
      </View>

      <View className="gap-1">
        <Text className="font-semibold">Endpoint</Text>
        <TextInput
          className="rounded-lg border border-gray-300 px-3 py-2"
          autoCapitalize="none"
          autoCorrect={false}
          value={apiUrl}
          onChangeText={setApiUrl}
        />
      </View>

      {feedback && (
        <View
          className={`rounded-lg border p-3 ${
            feedback.kind === 'ok' ? 'border-green-300 bg-green-50' : 'border-red-300 bg-red-50'
          }`}
        >
          <Text className={feedback.kind === 'ok' ? 'text-green-800' : 'text-red-700'}>{feedback.text}</Text>
        </View>
      )}

      <View className="flex-row gap-2">
        <Pressable
          className="flex-1 items-center rounded-lg bg-gray-200 py-3"
          disabled={busy !== null}
          onPress={() => run('test', () => testLlmSettings(input()), 'Conexão OK: a IA respondeu. Clique em Salvar para usar.')}
        >
          <Text className="font-semibold">{busy === 'test' ? 'Testando...' : 'Testar'}</Text>
        </Pressable>
        <Pressable
          className="flex-1 items-center rounded-lg bg-green-600 py-3"
          disabled={busy !== null}
          onPress={() => run('save', () => saveLlmSettings(input()), 'Configuração salva e já em uso.')}
        >
          <Text className="font-semibold text-white">{busy === 'save' ? 'Salvando...' : 'Testar e salvar'}</Text>
        </Pressable>
      </View>

      {status?.source === 'database' && (
        <Pressable
          className="items-center py-2"
          disabled={busy !== null}
          onPress={() => run('reset', resetLlmSettings, 'Voltou a usar a configuração dos segredos do Supabase.')}
        >
          <Text className="text-red-600 underline">
            {busy === 'reset' ? 'Restaurando...' : 'Restaurar configuração original'}
          </Text>
        </Pressable>
      )}

      <UsageSection />
    </ScrollView>
  );
}

const KNOWN_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function barColor(m: ModelUsage): string {
  if (m.remaining === 0) return 'bg-red-500';
  if (m.remainingPct !== null && m.remainingPct <= 0.1) return 'bg-yellow-500';
  return 'bg-emerald-500';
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
    <View className="gap-2 rounded-lg bg-gray-50 p-3">
      <Text className="font-semibold">{m.model}</Text>
      <View className="h-2 overflow-hidden rounded-full bg-gray-200">
        <View className={`h-2 ${barColor(m)}`} style={{ width: `${fill}%` }} />
      </View>
      <Text className="text-sm">
        {hasLimit
          ? `${m.requests} de ${m.limit} requisições hoje${pct !== null ? ` (${pct}% restante)` : ''}`
          : `${m.requests} requisições hoje · limite não configurado`}
      </Text>
      <Text className="text-xs text-gray-600">
        Tokens: {m.promptTokens} de entrada · {m.completionTokens} de saída
      </Text>
      <View className="flex-row items-center gap-2">
        <TextInput
          className="flex-1 rounded-lg border border-gray-300 px-3 py-2"
          placeholder="Limite diário"
          keyboardType="number-pad"
          value={value}
          onChangeText={setValue}
        />
        <Pressable className="rounded-lg bg-green-600 px-4 py-2" disabled={saving} onPress={save}>
          <Text className="font-semibold text-white">{saving ? 'Salvando...' : 'Salvar'}</Text>
        </Pressable>
      </View>
      {error && <Text className="text-sm text-red-700">{error}</Text>}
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
    <View className="mt-4 gap-3 border-t border-gray-200 pt-4">
      <Text className="text-xl font-bold">Uso da IA</Text>
      <Text className="text-xs text-gray-500">
        Os números são contados pelo app e podem diferir do Google AI Studio quando a mesma chave é usada fora do app.
      </Text>

      {error && (
        <View className="rounded-lg border border-red-300 bg-red-50 p-3">
          <Text className="text-red-700">{error}</Text>
        </View>
      )}
      {!usage && !error && <ActivityIndicator />}

      {usage && (
        <>
          {models.map((m) => (
            <ModelCard key={m.model} m={m} onSaved={refresh} />
          ))}

          <Text className="text-sm text-gray-700">
            Próximo reset:{' '}
            {new Date(usage.resets_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} (Brasília)
          </Text>

          <View className="gap-1 rounded-lg bg-gray-50 p-3">
            <Text className="font-semibold">Últimos 7 dias</Text>
            {usage.last7.length === 0 && <Text className="text-sm text-gray-600">Sem uso registrado.</Text>}
            {usage.last7.map((d) => (
              <Text key={d.day} className="text-sm">
                {d.day} · {d.requests} requisições · {d.totalTokens} tokens
              </Text>
            ))}
          </View>

          <View className="gap-1">
            <Text className="font-semibold">Email de alerta</Text>
            {!usage.email_configured && (
              <Text className="text-sm text-yellow-700">Alerta por email não configurado</Text>
            )}
            <View className="flex-row items-center gap-2">
              <TextInput
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2"
                placeholder="voce@exemplo.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />
              <Pressable className="rounded-lg bg-green-600 px-4 py-2" disabled={savingEmail} onPress={saveEmail}>
                <Text className="font-semibold text-white">{savingEmail ? 'Salvando...' : 'Salvar'}</Text>
              </Pressable>
            </View>
            {emailError && <Text className="text-sm text-red-700">{emailError}</Text>}
            {emailOk && !emailError && <Text className="text-sm text-green-700">Email salvo.</Text>}
          </View>
        </>
      )}
    </View>
  );
}
