import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import {
  getLlmStatus,
  isCurrentUserAdmin,
  resetLlmSettings,
  saveLlmSettings,
  testLlmSettings,
  type AdminResult,
  type LlmSettingsInput,
  type LlmStatus,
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
    </ScrollView>
  );
}
