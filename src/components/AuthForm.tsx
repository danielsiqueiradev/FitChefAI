import { Link, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import type { AuthResult } from '../services/auth';

type Props = {
  title: string;
  submitLabel: string;
  onSubmit: (email: string, password: string) => Promise<AuthResult>;
  altText: string;
  altHref: Href;
  altLabel: string;
  confirmPassword?: boolean;
};

export function AuthForm({
  title,
  submitLabel,
  onSubmit,
  altText,
  altHref,
  altLabel,
  confirmPassword = false,
}: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit() {
    if (!email.trim() || !password) {
      setError('Informe e-mail e senha.');
      return;
    }
    if (confirmPassword && password !== confirm) {
      setError('As senhas não coincidem.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    let result: AuthResult;
    try {
      result = await onSubmit(email, password);
    } catch {
      result = { error: 'Não foi possível conectar. Verifique sua internet e tente de novo.' };
    }
    setBusy(false);
    if (result && 'error' in result) setError(result.error);
    if (result && 'notice' in result) {
      setNotice(result.notice);
      setPassword('');
      setConfirm('');
    }
  }

  return (
    <View className="flex-1 justify-center bg-white px-6">
      <Text className="mb-6 text-2xl font-bold">{title}</Text>
      <TextInput
        className="mb-3 rounded-lg border border-gray-300 px-3 py-2"
        placeholder="E-mail"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <TextInput
        className="mb-3 rounded-lg border border-gray-300 px-3 py-2"
        placeholder="Senha"
        secureTextEntry
        autoCapitalize="none"
        value={password}
        onChangeText={setPassword}
      />
      {confirmPassword && (
        <TextInput
          className="mb-3 rounded-lg border border-gray-300 px-3 py-2"
          placeholder="Confirmar senha"
          secureTextEntry
          autoCapitalize="none"
          value={confirm}
          onChangeText={setConfirm}
        />
      )}
      {error && <Text className="mb-3 text-red-600">{error}</Text>}
      {notice && (
        <View className="mb-3 rounded-lg border border-green-300 bg-green-50 p-3">
          <Text className="text-green-800">{notice}</Text>
        </View>
      )}
      <Pressable
        className="items-center rounded-lg bg-green-600 py-3"
        disabled={busy}
        onPress={handleSubmit}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">{submitLabel}</Text>}
      </Pressable>
      <View className="mt-4 flex-row justify-center">
        <Text>{altText} </Text>
        <Link href={altHref} className="font-semibold text-green-700">
          {altLabel}
        </Link>
      </View>
    </View>
  );
}
