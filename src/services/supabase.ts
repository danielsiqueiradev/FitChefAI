import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Defina EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY (veja .env.example).',
  );
}

// Fora do navegador (renderização no servidor) não existe 'window'.
const isServer = typeof window === 'undefined';
// No navegador, deixe o supabase-js usar o armazenamento padrão (localStorage). O
// AsyncStorage só é usado no app nativo (iOS/Android), que é a configuração recomendada.
const isNative = Platform.OS === 'ios' || Platform.OS === 'android';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    ...(isNative ? { storage: AsyncStorage } : {}),
    autoRefreshToken: !isServer,
    persistSession: !isServer,
    detectSessionInUrl: false,
  },
});
