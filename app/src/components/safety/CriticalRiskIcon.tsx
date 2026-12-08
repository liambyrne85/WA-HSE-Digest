import { clsx } from 'clsx';
import { ArrowDownToLine, Construction, Container, LockKeyhole, ThermometerSun, Truck, Weight, Zap } from 'lucide-react';

// Stand-in critical risk badges: safety yellow and black, with the code. Swap for the supplied
// BCS-CR tiles (cr-tile-01.png …) when the files are added to the app.
const ICON: Record<string, typeof Zap> = {
  'BCS-CR-01': ArrowDownToLine,
  'BCS-CR-02': Construction,
  'BCS-CR-03': Weight,
  'BCS-CR-04': Zap,
  'BCS-CR-05': Truck,
  'BCS-CR-06': Container,
  'BCS-CR-07': ThermometerSun,
  'BCS-CR-08': LockKeyhole,
};

export function CriticalRiskIcon({ code, className }: { code: string; className?: string }) {
  const Icon = ICON[code] ?? Construction;
  return (
    <span className={clsx('flex shrink-0 items-center justify-center border-2 border-graphite bg-warning text-graphite', className ?? 'h-12 w-12')} aria-hidden="true">
      <Icon className="h-3/5 w-3/5" strokeWidth={2.5} />
    </span>
  );
}
