import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { blockerText } from './code-sheet';

const t = messages.productPicking;

describe('제품 피킹 막힘 문구', () => {
  it('품질 보류 LOT 은 LOT 번호와 함께 OQC 보류와 다른 문구로 보인다', () => {
    expect(blockerText({ code: 'LOT_ON_HOLD', lotNo: 'P-7' })).toBe(t.blocker.LOT_ON_HOLD('P-7'));
    expect(blockerText({ code: 'LOT_ON_HOLD', lotNo: 'P-7' })).not.toBe(
      blockerText({ code: 'HELD', lotNo: 'P-7' }),
    );
  });
});
