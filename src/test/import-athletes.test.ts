import { describe, expect, it } from 'vitest';

import { summarizeAthletes, validateAthletes } from '../../scripts/import-athletes.mjs';

const validRows = [
  {
    email: 'synthetic-one@example.test',
    full_name_en: 'Synthetic One',
    full_name_ar: 'اختبار واحد',
    gender: 'male',
    athlete_number: 'SYN-001',
  },
  {
    email: 'synthetic-two@example.test',
    full_name_en: 'Synthetic Two',
    full_name_ar: 'اختبار اثنان',
    gender: 'female',
  },
];

describe('private athlete import validation', () => {
  it('reports aggregate counts only for a valid dry run', () => {
    const rows = validateAthletes(validRows);
    expect(summarizeAthletes(rows)).toEqual({ total: 2, male: 1, female: 1, withOptionalIdentifier: 1 });
  });

  it('rejects duplicate normalized addresses before any write', () => {
    expect(() => validateAthletes([
      validRows[0],
      { ...validRows[1], email: ' SYNTHETIC-ONE@EXAMPLE.TEST ' },
    ])).toThrow('duplicate normalized address');
  });

  it('rejects missing authoritative gender and names before any write', () => {
    expect(() => validateAthletes([{ email: 'invalid@example.test', full_name_en: '', gender: '' }])).toThrow();
  });
});
