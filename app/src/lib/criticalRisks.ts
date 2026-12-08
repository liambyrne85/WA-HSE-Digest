// BCS critical risks (BCS-CR-01 to 08). Names match the critical_risks lookup list.
export interface CriticalRisk { code: string; name: string }

export const CRITICAL_RISKS: CriticalRisk[] = [
  { code: 'BCS-CR-01', name: 'Falls from Height' },
  { code: 'BCS-CR-02', name: 'Temporary Structural Collapse' },
  { code: 'BCS-CR-03', name: 'Dropped or Uncontrolled Objects' },
  { code: 'BCS-CR-04', name: 'Electricity' },
  { code: 'BCS-CR-05', name: 'Vehicles and Mobile Plant' },
  { code: 'BCS-CR-06', name: 'Confined Spaces' },
  { code: 'BCS-CR-07', name: 'Heat Illness' },
  { code: 'BCS-CR-08', name: 'Isolation and Unexpected Plant Start-up' },
];

export const criticalRiskName = (code: string) => CRITICAL_RISKS.find((r) => r.code === code)?.name ?? code;

/** Take 5 answer for the critical risks question: each ticked risk, with "are the controls in place?". */
export type CriticalRiskAnswer = Record<string, 'in' | 'yes' | 'no' | 'unsure'>;

/** Ticked risks whose controls are not in place (No) or not known (Unsure). */
export const flaggedRisks = (v: unknown) =>
  v && typeof v === 'object' ? Object.entries(v as Record<string, string>).filter(([, a]) => a === 'no' || a === 'unsure').map(([c, a]) => ({ code: c, answer: a })) : [];
