// Brand colours are CSS variables (space-separated RGB) so Tailwind classes like
// bg-brand-500/20 keep working. The values are the locked BCS palette.
import type { AppSettings } from './types';

export const DEFAULT_SETTINGS: AppSettings = {
  company_name: 'BCS GRIT',
  primary_color: '#1b1f24',
  accent_color: '#ff5f1f',
  dark_color: '#1b1f24',
  logo_url: null,
};

/**
 * BCS brand palette (BCS-App-Brand-Kit.md section 5). Locked: every shade maps to a brand colour,
 * so existing brand-/steel-/hivis- classes stay on-brand. Orange has no tints.
 */
const GRAPHITE = '#1B1F24', GRAPHITE_DEEP = '#121519', GUNMETAL = '#3A434D', STEEL = '#5F6873', CONCRETE = '#F1F2F4';
const LINE = '#DADDE1', LINE_DARK = '#323942', LIGHT_STEEL = '#D5D9DE', MID_STEEL = '#AEB5BD';
const ORANGE = '#FF5F1F', ORANGE_HOVER = '#FF7A45', ORANGE_TEXT = '#B83F0F';
export const BCS_SCALES: Record<'brand' | 'steel' | 'hivis', Record<number, string>> = {
  // Primary = Graphite (buttons, links, active states); 600 = hover (Gunmetal)
  brand: { 50: CONCRETE, 100: CONCRETE, 200: LINE, 300: MID_STEEL, 400: STEEL, 500: GRAPHITE, 600: GUNMETAL, 700: GRAPHITE, 800: GRAPHITE, 900: GRAPHITE_DEEP },
  // Neutrals: White/Concrete surfaces, Steel muted text, Graphite text and header
  steel: { 50: CONCRETE, 100: CONCRETE, 200: LINE, 300: LIGHT_STEEL, 400: MID_STEEL, 500: STEEL, 600: STEEL, 700: GUNMETAL, 800: LINE_DARK, 900: GRAPHITE, 950: GRAPHITE_DEEP },
  // Accent = Signal Orange; 600/700 = small orange text on White
  hivis: { 50: CONCRETE, 100: CONCRETE, 300: ORANGE_HOVER, 400: ORANGE_HOVER, 500: ORANGE, 600: ORANGE_TEXT, 700: ORANGE_TEXT },
};
const rgb = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

export function themeVars() {
  const out: Record<string, string> = {};
  for (const [name, scale] of Object.entries(BCS_SCALES)) for (const [shade, hex] of Object.entries(scale)) out[`--${name}-${shade}`] = rgb(hex);
  return out;
}

/** Colours, fonts and logo are fixed by the BCS brand kit; settings only change the name used in titles and emails. */
export function applyTheme(s: AppSettings) {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(themeVars())) root.style.setProperty(k, v);
  document.title = s.company_name || DEFAULT_SETTINGS.company_name;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', GRAPHITE);
}

export const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
