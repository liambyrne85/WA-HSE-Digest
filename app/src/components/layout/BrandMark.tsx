import { clsx } from 'clsx';
import { APP_ICON, DECKS_LIGHT, LOGO_DARK, LOGO_LIGHT } from './bcsLogo';

const svgBox = '[&>svg]:block [&>svg]:h-full [&>svg]:w-auto';

/** The BCS decks: app icon (Graphite square) for dark places, decks only for light ones. */
export function BrandMark({ className, tile = true }: { className?: string; tile?: boolean }) {
  return <span className={clsx('inline-block shrink-0', svgBox, className)} dangerouslySetInnerHTML={{ __html: tile ? APP_ICON : DECKS_LIGHT }} />;
}

/**
 * The full BCS logo, exactly as supplied in the brand kit: 4.2 (white lettering) on Graphite,
 * 4.1 (Graphite lettering) on White or Concrete. Clear space is built into the file.
 */
export function BrandLockup({ dark = true, size = 'md' }: { dark?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const h = size === 'lg' ? 'h-20' : size === 'sm' ? 'h-10' : 'h-12';
  return <span className={clsx('inline-block shrink-0', svgBox, h)} dangerouslySetInnerHTML={{ __html: dark ? LOGO_DARK : LOGO_LIGHT }} />;
}

/**
 * BCS WELL-BEING (program sub-brand). The BCS part is the master logo exactly as supplied; WELL-BEING sits
 * under it on one line, in Archivo Black capitals, the same width as the BCS letters. Clear space is a quarter
 * of a letter's height on every side. Minimum 160 px wide.
 * on="dark": white lettering, for Deep Tide or Graphite. on="light": Graphite BCS with Deep Tide WELL-BEING, for White or Salt Mist.
 */
export function WellbeingLockup({ on = 'dark', className }: { on?: 'dark' | 'light'; className?: string }) {
  // The BCS letters run from x 176.4 to 635.47 and sit between y 30 and 150 in the master file (viewBox 665.47 × 180).
  const svg = (on === 'dark' ? LOGO_DARK : LOGO_LIGHT)
    .replace('viewBox="0 0 665.47 180.00"', 'viewBox="0 0 665.47 228.00"')
    .replace('aria-label="BCS"', 'aria-label="BCS Well-being"')
    .replace('<title>BCS</title>', '<title>BCS Well-being</title>')
    .replace(/<\/svg>$/, `<text x="176.40" y="196" textLength="459.07" lengthAdjust="spacingAndGlyphs" font-family="'Archivo Black', 'Arial Black', sans-serif" font-size="44" fill="${on === 'dark' ? '#FFFFFF' : '#0E4A52'}">WELL-BEING</text></svg>`);
  return <span className={clsx('inline-block shrink-0', svgBox, className ?? 'h-16')} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** The app's name. The brand is BCS; GRIT is the app, named after the BCS values. */
export const APP_NAME = 'BCS GRIT';

/** BCS logo with the app name beside it, split by a rule so "GRIT" never reads as part of the logo. */
export function AppLockup({ dark = true, size = 'md' }: { dark?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const text = size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-lg' : 'text-xl';
  const rule = size === 'lg' ? 'h-12' : 'h-7';
  return (
    <span className="inline-flex items-center gap-3">
      <BrandLockup dark={dark} size={size} />
      <span aria-hidden="true" className={clsx('w-px', rule, dark ? 'bg-steel-300' : 'bg-steel-700')} />
      <span className={clsx('font-display uppercase leading-none tracking-[0.04em]', text, dark ? 'text-white' : 'text-steel-900')}>GRIT</span>
    </span>
  );
}

/** Legal line for fine print (footer, sign-in page, public pages). */
export const LEGAL_LINE = `© ${new Date().getFullYear()} Byrne Contracting Services Pty Ltd (BCS) · ACN 704 309 517 · Western Australia`;

/** How to reach BCS: shown under the legal line on public pages and in emails. */
export const CONTACT = { phone: '0429 173 637', tel: '+61429173637', web: 'byrnecontracting.com.au' };

export function ContactLine({ className }: { className?: string }) {
  return (
    <p className={className}>
      <a href={`tel:${CONTACT.tel}`} className="underline-offset-2 hover:underline">{CONTACT.phone}</a>
      {' · '}
      <a href={`https://${CONTACT.web}`} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">{CONTACT.web}</a>
    </p>
  );
}
