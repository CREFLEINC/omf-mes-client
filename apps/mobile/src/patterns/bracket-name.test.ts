import { describe, expect, it } from 'vitest';

import { bracketPartsOf } from './bracket-name';

describe('품목명의 괄호', () => {
  it('괄호 부분을 앞 글자와 나누고, 글자는 하나도 빼지 않는다', () => {
    expect(bracketPartsOf('PIN PIPE 【 40100-018BK0 】')).toEqual([
      'PIN PIPE ',
      '【 40100-018BK0 】',
    ]);
    expect(bracketPartsOf('GEAR PULLEY:FEED')).toEqual(['GEAR PULLEY:FEED']);
    expect(bracketPartsOf('')).toEqual([]);
  });
});
