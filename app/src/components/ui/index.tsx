import { clsx } from 'clsx';
import { Loader2, X } from 'lucide-react';
import { cloneElement, forwardRef, isValidElement, useEffect, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import type { BadgeColor } from '../../lib/types';

// ---------------------------------------------------------------------------
// Button — min 44px touch targets; "lg" = 56px for field use.
// ---------------------------------------------------------------------------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark' | 'accent' | 'onDark';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

// BCS: primary = Graphite (hover Gunmetal); accent = Signal Orange with Graphite text, one per screen at most;
// secondary = 2 px Graphite outline. Bold capitals, square corners, 44 px minimum.
const variants: Record<Variant, string> = {
  primary: 'border-2 border-steel-900 bg-steel-900 text-white hover:border-steel-700 hover:bg-steel-700',
  secondary: 'border-2 border-steel-900 bg-white text-steel-900 hover:bg-steel-100',
  ghost: 'border-2 border-transparent text-steel-900 hover:bg-steel-100',
  danger: 'border-2 border-red-600 bg-red-600 text-white hover:opacity-90',
  dark: 'border-2 border-steel-900 bg-steel-900 text-white hover:border-steel-700 hover:bg-steel-700',
  onDark: 'border-2 border-white bg-transparent text-white hover:bg-steel-800',
  accent: 'border-2 border-hivis-500 bg-hivis-500 text-steel-900 hover:border-hivis-400 hover:bg-hivis-400',
};
const sizes: Record<Size, string> = {
  sm: 'min-h-[44px] px-3 text-[13px] gap-1.5',
  md: 'min-h-[44px] px-5 text-sm gap-2',
  lg: 'min-h-[56px] px-6 text-[15px] gap-2.5',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex select-none items-center justify-center font-bold uppercase tracking-[0.06em] transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        variants[variant], sizes[size], block && 'w-full', className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : icon}
      {children}
    </button>
  );
});

// ---------------------------------------------------------------------------
// Badge
// ---------------------------------------------------------------------------
// BCS square tags: neutral (Concrete), Gunmetal, outline, warning (safety yellow + Graphite),
// success and error (white text). Status colours are functional only.
const badgeColors: Record<BadgeColor, string> = {
  slate: 'bg-steel-100 text-steel-900 ring-steel-200',
  blue: 'bg-steel-700 text-white ring-steel-700',
  amber: 'bg-amber-400 text-steel-900 ring-amber-400',
  orange: 'bg-amber-400 text-steel-900 ring-amber-400',
  green: 'bg-emerald-600 text-white ring-emerald-600',
  red: 'bg-red-600 text-white ring-red-600',
  purple: 'bg-white text-steel-900 ring-steel-900',
};

/** Darken a #rrggbb colour (0..1) — used for readable text on custom-colour badges. */
function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(c * (1 - amount)).toString(16).padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

export function Badge({ color = 'slate', children, dot = true, className }: { color?: BadgeColor | string; children: ReactNode; dot?: boolean; className?: string }) {
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    return (
      <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-0.5 text-xs font-bold uppercase tracking-[0.08em] ring-1 ring-inset', className)}
        style={{ backgroundColor: `${color}1f`, color: shade(color, 0.45), boxShadow: `inset 0 0 0 1px ${color}80` }}>
        {dot && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />}
        {children}
      </span>
    );
  }
  const c = (color in badgeColors ? color : 'slate') as BadgeColor;
  return (
    <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-0.5 text-xs font-bold uppercase tracking-[0.08em] ring-1 ring-inset', badgeColors[c], className)}>
      {dot && <span className="h-1.5 w-1.5 bg-current opacity-70" />}
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------
export function Field({ label, hint, error, children, required, htmlFor }: { label: string; hint?: string; error?: string | null; children: ReactNode; required?: boolean; htmlFor?: string }) {
  const autoId = useId();
  // Associate the label with a single form-control child automatically (a11y + testability).
  let control = children;
  let id = htmlFor;
  if (!id && isValidElement<{ id?: string }>(children)) {
    const t = children.type;
    const isControl = t === Input || t === Select || t === Textarea || (typeof t === 'string' && ['input', 'select', 'textarea'].includes(t));
    if (isControl) {
      id = children.props.id ?? autoId;
      control = cloneElement(children, { id });
    }
  }
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label} {required && <span className="text-hivis-700">*</span>}
      </label>
      {control}
      {hint && !error && <p className="mt-1 text-xs text-steel-500">{hint}</p>}
      {error && <p className="mt-1 text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={clsx('input', className)} {...p} />;
});

export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx('input min-h-[96px]', className)} {...p} />;
}

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx('input appearance-none bg-[length:20px] bg-[right_10px_center] bg-no-repeat pr-10', className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%231B1F24' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
      {...p}>
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label, disabled, size = 'md' }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative inline-flex shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
        size === 'md' ? 'h-8 w-14' : 'h-6 w-11',
        checked ? 'bg-steel-900' : 'bg-steel-400',
      )}
    >
      <span className={clsx(
        'inline-block transform bg-white transition-transform',
        size === 'md' ? 'h-6 w-6' : 'h-4 w-4',
        checked ? (size === 'md' ? 'translate-x-7' : 'translate-x-6') : 'translate-x-1',
      )} />
    </button>
  );
}

export function Checkbox({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg py-1">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 rounded border-2 border-steel-300 text-brand-500 accent-brand-500" />
      <span>
        <span className="block text-sm font-semibold text-steel-800">{label}</span>
        {description && <span className="block text-xs text-steel-500">{description}</span>}
      </span>
    </label>
  );
}

// ---------------------------------------------------------------------------
// Layout primitives
// ---------------------------------------------------------------------------
export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <span className="bcs-rule" aria-hidden="true" />
        {eyebrow && <p className="mb-1 text-xs font-bold uppercase tracking-[0.12em] text-hivis-700">{eyebrow}</p>}
        <h1 className="text-[1.875rem] text-steel-900 sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-steel-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, title, actions, padded = true }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode; padded?: boolean }) {
  return (
    <section className={clsx('card min-w-0', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-steel-200 px-4 py-3">
          <h2 className="text-lg text-steel-900">{title}</h2>
          {actions}
        </header>
      )}
      <div className={clsx(padded && 'p-4')}>{children}</div>
    </section>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center border border-dashed border-steel-500 bg-white px-6 py-12 text-center">
      {icon && <div className="mb-3 text-steel-500">{icon}</div>}
      <p className="font-display text-xl text-steel-900">{title}</p>
      {body && <p className="mt-1 max-w-md text-sm text-steel-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-steel-500" role="status">
      <Loader2 className="h-6 w-6 animate-spin" /> <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3 border-l-4 border-red-600 bg-steel-100 px-4 py-3 text-sm text-steel-900">
      <span className="font-medium">{message}</span>
      {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string; count?: number }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div role="tablist" className="inline-flex min-w-full gap-1 border-b border-steel-200 sm:min-w-0">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={value === t.key}
            onClick={() => onChange(t.key)}
            className={clsx(
              '-mb-px flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap border-b-[3px] px-4 text-sm font-bold transition-colors sm:flex-none',
              value === t.key ? 'border-hivis-500 text-steel-900' : 'border-transparent text-steel-600 hover:text-steel-900',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={clsx('px-1.5 text-xs', value === t.key ? 'bg-steel-900 text-white' : 'bg-steel-100 text-steel-900')}>{t.count}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Responsive modal: bottom sheet on mobile, centred dialog / side drawer on desktop.
 */
export function Modal({ open, onClose, title, children, footer, wide, drawer }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean; drawer?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-steel-950/60" onClick={onClose} />
      <div
        className={clsx(
          'relative flex max-h-[92vh] w-full flex-col bg-white shadow',
          'rounded-t-2xl sm:rounded-2xl',
          drawer ? 'sm:fixed sm:inset-y-0 sm:right-0 sm:max-h-none sm:max-w-xl sm:rounded-none sm:rounded-l-2xl' : wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
      >
        <header className="flex items-center justify-between gap-3 border-b border-steel-200 px-5 py-4">
          <h2 className="text-xl text-steel-900">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-steel-500 hover:bg-steel-100">
            <X className="h-6 w-6" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="pb-safe flex flex-col-reverse gap-2 border-t border-steel-200 px-5 py-3 sm:flex-row sm:justify-end">{footer}</footer>}
      </div>
    </div>
  );
}

export function Avatar({ name, size = 'md', className }: { name: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = size === 'sm' ? 'h-8 w-8 text-xs' : size === 'lg' ? 'h-16 w-16 text-xl' : 'h-10 w-10 text-sm';
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join('') || '?';
  return (
    <span className={clsx('inline-flex shrink-0 items-center justify-center bg-steel-700 font-bold text-white', s, className)}>
      {letters}
    </span>
  );
}

export function StatCard({ label, value, icon, tone = 'slate', hint, placeholder }: { label: string; value: ReactNode; icon?: ReactNode; tone?: BadgeColor; hint?: string; placeholder?: boolean }) {
  const toneBar: Record<BadgeColor, string> = {
    slate: 'bg-steel-400', blue: 'bg-blue-500', amber: 'bg-amber-500', orange: 'bg-orange-500',
    green: 'bg-emerald-500', red: 'bg-red-500', purple: 'bg-violet-500',
  };
  return (
    <div className="card relative overflow-hidden p-4">
      <span className={clsx('absolute inset-y-0 left-0 w-1.5', toneBar[tone])} />
      <div className="flex items-start justify-between gap-2 pl-1">
        <p className="text-xs font-bold uppercase tracking-wider text-steel-500">{label}</p>
        {icon && <span className="text-steel-500">{icon}</span>}
      </div>
      <p className={clsx('mt-2 pl-1 font-display text-4xl leading-none', placeholder ? 'text-steel-500' : 'text-steel-900')}>{value}</p>
      {hint && <p className="mt-2 pl-1 text-xs font-medium text-steel-500">{hint}</p>}
    </div>
  );
}
export { Combobox, type ComboOption } from './Combobox';
