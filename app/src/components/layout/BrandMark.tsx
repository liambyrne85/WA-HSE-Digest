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
