export type AssessmentInput = Record<string, string | undefined>;
export type AssessmentResult = {
  method: string; methodLabel: string; sex: string | null; status: 'missing' | 'calculated' | 'invalid'; message: string;
  bf: number | null; whtr: number | null; fatMass: number | null; leanMass: number | null; metrics: Record<string, number | null>;
};
export type EnergyResult = { status: 'missing' | 'calculated' | 'invalid'; tmb: number | null; get: number | null; message: string };
export function getSkinfoldSites(method: string, sex: string | null | undefined): string[];
export function calculateBodyAssessment(input?: AssessmentInput): AssessmentResult;
export function calculateEnergyExpenditure(input?: AssessmentInput): EnergyResult;
