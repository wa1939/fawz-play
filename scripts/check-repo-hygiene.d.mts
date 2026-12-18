export type HygieneFinding = {
  file: string;
  ruleId: string;
};

export function scanText(file: string, text: string): HygieneFinding[];
export function oversizedTextFinding(file: string, size: number): HygieneFinding | undefined;
export function formatFindings(findings: HygieneFinding[]): string;
