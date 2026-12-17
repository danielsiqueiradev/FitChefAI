-- FitChef AI: foto de perfil do usuário.
-- Cria o bucket público "avatars", as políticas de acesso e a coluna avatar_url no perfil.
-- Migração aditiva: nenhuma linha existente muda.

-- Bucket público (leitura por qualquer um; escrita controlada pelas políticas abaixo).
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- Cada usuário só escreve/atualiza/apaga dentro da própria pasta (primeiro segmento do caminho = user_id).
-- A leitura é liberada porque o bucket é público e as URLs são usadas no <img>.
CREATE POLICY "Avatar: leitura pública"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

CREATE POLICY "Avatar: envio na própria pasta"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Avatar: atualização na própria pasta"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Avatar: remoção na própria pasta"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

-- URL pública da foto, guardada no perfil.
ALTER TABLE public.user_nutrition_profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT;
