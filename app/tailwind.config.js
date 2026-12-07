/** @type {import('tailwindcss').Config} */
// BCS brand kit: colours only from the locked palette, Archivo Black / Archivo, square corners.
const G = '#1B1F24', GM = '#3A434D', ST = '#5F6873', CO = '#F1F2F4', LN = '#DADDE1', MS = '#AEB5BD';
const ERROR = '#B42318', SUCCESS = '#1E7B4A', WARNING = '#FFC20E', ORANGE = '#FF5F1F', ORANGE_HOVER = '#FF7A45', ORANGE_TEXT = '#B83F0F';
// Light shades of a status colour are Concrete / line (no coloured tints); strong shades are the status colour.
const status = (c) => ({ 50: CO, 100: CO, 200: LN, 300: c, 400: c, 500: c, 600: c, 700: c, 800: c, 900: c, 950: c });
const neutral = { 50: CO, 100: CO, 200: LN, 300: MS, 400: ST, 500: GM, 600: GM, 700: G, 800: G, 900: G, 950: G };
const varScale = (name, shades) => Object.fromEntries(shades.map((s) => [s, `rgb(var(--${name}-${s}) / <alpha-value>)`]));
const radius = Object.fromEntries(['none', 'sm', 'DEFAULT', 'md', 'lg', 'xl', '2xl', '3xl', 'full'].map((k) => [k, '0']));

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    borderRadius: radius,
    extend: {
      fontFamily: {
        sans: ['Archivo', 'Arial', '"Helvetica Neue"', 'Helvetica', 'sans-serif'],
        display: ['"Archivo Black"', '"Arial Black"', 'Arial', '"Helvetica Neue"', 'Helvetica', 'sans-serif'],
        // References and codes stay in Archivo (no monospace in the brand); tabular figures keep them aligned.
        mono: ['Archivo', 'Arial', '"Helvetica Neue"', 'Helvetica', 'sans-serif'],
      },
      colors: {
        brand: varScale('brand', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        steel: varScale('steel', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        hivis: varScale('hivis', [50, 100, 300, 400, 500, 600, 700]),
        // Status colours (functional only)
        red: status(ERROR), rose: status(ERROR),
        emerald: status(SUCCESS), green: status(SUCCESS),
        amber: { ...status(WARNING), 600: GM, 700: G, 800: G, 900: G, 950: G }, // safety yellow is never text on White
        yellow: { ...status(WARNING), 600: GM, 700: G, 800: G, 900: G, 950: G },
        orange: { 50: CO, 100: CO, 200: LN, 300: ORANGE_HOVER, 400: ORANGE_HOVER, 500: ORANGE, 600: ORANGE_TEXT, 700: ORANGE_TEXT, 800: ORANGE_TEXT, 900: ORANGE_TEXT, 950: ORANGE_TEXT },
        blue: neutral, sky: neutral, indigo: neutral, violet: neutral, purple: neutral, slate: neutral, gray: neutral,
        graphite: { DEFAULT: G, deep: '#121519' }, gunmetal: GM, concrete: CO, line: { DEFAULT: LN, dark: '#323942' },
        error: ERROR, success: SUCCESS, warning: WARNING,
        // Wellbeing section only (Ocean). White text on DEFAULT passes 5.9:1.
        // Wellbeing sub-brand, Coast range (BCS Well-being logo and colours, v2, December 2026).
        // About 60% White and Salt Mist, 25% Deep Tide, 10% Sea Teal, Signal Orange under 5%.
        // Sea Teal on Salt Mist is for large text only; use Deep Tide for small text on Salt Mist.
        coast: { tide: '#0E4A52', teal: '#1B7C85', mist: '#D9EEEF' },
      },
      boxShadow: { card: 'none', DEFAULT: '0 1px 2px rgba(27,31,36,.08), 0 4px 12px rgba(27,31,36,.06)' },
    },
  },
  plugins: [],
};
