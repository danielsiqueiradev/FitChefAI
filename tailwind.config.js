/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  // 'class' evita o erro "Cannot manually set color scheme" do NativeWind na web.
  darkMode: 'class',
  theme: { extend: {} },
  plugins: [],
};
