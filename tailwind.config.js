/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  // 'class' evita o erro "Cannot manually set color scheme" do NativeWind na web.
  darkMode: 'class',
  theme: {
    extend: {
      // Fontes carregadas só na web (ver src/theme/fonts.ts).
      fontFamily: {
        geist: ['Geist', 'system-ui', 'sans-serif'],
        // Nome com espaço precisa de aspas no CSS gerado.
        'geist-mono': ['"Geist Mono"', 'ui-monospace', 'monospace'],
      },
      // Tokens do tema escuro das telas de login e cadastro.
      colors: {
        ink: '#070B09',
        surface: 'rgba(255,255,255,0.04)',
        line: 'rgba(255,255,255,0.08)',
        fg: '#ECF2EE',
        muted: '#8A9890',
        mint: { DEFAULT: '#34E5A0', soft: 'rgba(52,229,160,0.12)' },
        danger: '#FF7A7A',
        warn: { DEFAULT: '#FFB84D', soft: 'rgba(255,184,77,0.12)' },
      },
    },
  },
  plugins: [],
};
