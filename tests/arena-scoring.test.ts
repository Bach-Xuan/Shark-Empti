import { answersMatch,calculateArenaScore,isTrustedArenaExam,parseNumericAnswer } from '@/lib/arena-scoring';
import { describe,expect,it } from 'vitest';

describe('Arena numeric scoring', () => {
  it('accepts integers and decimals in up to four squares', () => {
    for (const invalid of ['', ' ', ' 1', '1 ', '1.', '1,', '.5', ',5', '-.25', '-,25', '1-2', '1.-5', '0,5-', '-0-5', '01-', '-.', ',', '1,2.', '1..2', '2,,5', '1e2', '-1.25', '+1', '−1', '-', '1-', '--1', '1 kg', '４', '-1000', '00001']) {
      expect(parseNumericAnswer(invalid)).toBeNull();
    }
    expect(parseNumericAnswer('-999')).toBe(-999);
    expect(parseNumericAnswer('9999')).toBe(9999);
    expect(parseNumericAnswer('0')).toBe(0);
  });

  it('reserves the single digit 0 for zero across the entire four-slot alphabet', () => {
    const mismatches: string[] = [];
    function visit(value: string) {
      const digits = value.replace(/^-/, '').split(/[.,]/);
      const complete = digits.length <= 2 && digits.every(part => /^[0-9]+$/.test(part));
      const expected = complete && (value === '0' || /[1-9]/.test(value)) ? Number(value.replace(',', '.')) : null;
      if (!Object.is(parseNumericAnswer(value), expected)) mismatches.push(value);
      if (value.length < 4) for (const next of '0123456789-.,') visit(value + next);
    }
    visit('');
    expect(mismatches).toEqual([]);
  });

  it('rounds all supported attempt sizes at the exact half-percent boundary', () => {
    const question = { question: 'Zero?', type: 'Short Answer', correct: '0' };
    const errors: string[] = [];
    for (let total = 1; total <= 50; total++) {
      const bank = Array.from({ length: total }, () => question);
      for (let count = 0; count <= total; count++) {
        const answers = bank.map((_, index) => index < count ? '0' : '1');
        const exact = Math.floor((count * 200 + total) / (2 * total));
        if (calculateArenaScore(bank, answers) !== exact) errors.push(`${count}/${total}`);
      }
    }
    expect(errors).toEqual([]);
  });

  it('compares exact numeric values only after validating both strings', () => {
    const negative = { question: 'x', type: 'Short Answer', correct: '-15' };
    expect(answersMatch(negative, '-015')).toBe(true);
    expect(answersMatch(negative, '15')).toBe(false);
    expect(answersMatch(negative, '-15.0')).toBe(false);
    expect(answersMatch({ ...negative, correct: '1.5' }, '1,50')).toBe(true);
    expect(answersMatch({ ...negative, correct: '-1,5' }, '-1.5')).toBe(true);
    expect(answersMatch({ ...negative, correct: '-1,5' }, '-1.6')).toBe(false);
    expect(answersMatch({ ...negative, correct: '0.5' }, ',5')).toBe(false);
    expect(answersMatch({ ...negative, correct: '-.25' }, '-,25')).toBe(false);
    expect(answersMatch({ ...negative, correct: '0.25' }, '0,25')).toBe(true);
    expect(answersMatch({ ...negative, correct: '-0.5' }, '-0,5')).toBe(true);
    expect(answersMatch({ ...negative, correct: '1..2' }, '1..2')).toBe(false);
  });

  it('scores a full answer set and rejects legacy free-text short answers', () => {
    const questions = [
      { question: 'q1', type: 'Multiple Choice', correct: 'A' },
      { question: 'q2', type: 'Short Answer', correct: '42' },
    ];
    expect(calculateArenaScore(questions, ['a', '0042'])).toBe(50);
    expect(calculateArenaScore(questions, [' A ', '0042'])).toBe(100);
    expect(isTrustedArenaExam(questions)).toBe(true);
    expect(isTrustedArenaExam([{ question: 'q', type: 'Short Answer', correct: 'forty two' }])).toBe(false);
  });
});
