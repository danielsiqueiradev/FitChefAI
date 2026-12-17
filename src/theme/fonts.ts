import { Platform } from 'react-native';

const GEIST_URL =
  'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500;600&display=swap';

/** Carrega Geist e Geist Mono do Google Fonts. Só na web; no celular fica a fonte do sistema. */
export function loadWebFonts(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.querySelector(`link[href="${GEIST_URL}"]`)) return;
  for (const href of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']) {
    const pre = document.createElement('link');
    pre.rel = 'preconnect';
    pre.href = href;
    if (href.includes('gstatic')) pre.crossOrigin = 'anonymous';
    document.head.appendChild(pre);
  }
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = GEIST_URL;
  document.head.appendChild(link);
}

/**
 * Classes de fonte para usar com NativeWind. No celular a Geist não está carregada,
 * então as classes ficam vazias para não pedir uma fonte que não existe.
 */
export const fontSans = Platform.OS === 'web' ? 'font-geist' : '';
export const fontMono = Platform.OS === 'web' ? 'font-geist-mono' : '';
