import { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';

import type { Notice, NoticeAction } from '../domain/notices';
import { fontMono, fontSans } from '../theme/fonts';

export interface NoticeDialogProps {
  notice: Notice | null;
  onClose: () => void;
  onAction: (action: NoticeAction) => void;
}

/** Pop-up de aviso. Não fecha sozinho ao tocar na ação: o pai decide. */
export function NoticeDialog({ notice, onClose, onAction }: NoticeDialogProps) {
  const open = notice !== null;

  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!notice) return null;
  const isError = notice.tone === 'error';

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable
        accessibilityLabel="Fechar aviso"
        onPress={onClose}
        style={{ flex: 1, backgroundColor: 'rgba(7,11,9,0.75)', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      >
        {/* Pressable vazio evita que o toque na caixa chegue ao fundo. */}
        <Pressable
          accessible={false}
          onPress={() => {}}
          accessibilityViewIsModal
          className={`w-full max-w-md gap-4 rounded-3xl border bg-ink p-6 ${isError ? 'border-danger' : 'border-warn'}`}
        >
          <Text accessibilityRole="header" className={`text-lg font-semibold text-fg ${fontSans}`}>
            {notice.title}
          </Text>
          <Text accessibilityLiveRegion="assertive" className={`text-sm leading-relaxed text-fg/80 ${fontMono}`}>
            {notice.body}
          </Text>
          <View className="flex-row flex-wrap justify-end gap-2">
            {notice.action && (
              <Pressable
                accessibilityRole="button"
                onPress={() => onAction(notice.action!)}
                className="h-11 items-center justify-center rounded-full bg-mint px-5"
              >
                <Text className={`text-sm font-semibold text-ink ${fontSans}`}>{notice.action.label}</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              className="h-11 items-center justify-center rounded-full border border-line px-5"
            >
              <Text className={`text-sm font-medium text-fg ${fontSans}`}>Entendi</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function useNotice(): { notice: Notice | null; show: (n: Notice) => void; close: () => void } {
  const [notice, setNotice] = useState<Notice | null>(null);
  const show = useCallback((n: Notice) => setNotice(n), []);
  const close = useCallback(() => setNotice(null), []);
  return { notice, show, close };
}
