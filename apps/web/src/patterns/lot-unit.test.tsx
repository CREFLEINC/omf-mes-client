import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { issuedLotUnitOf } from './lot-unit';
import { PopLotNo } from './pop-lot-no';

const INBOUND = 'RM-1001|300|261117|100330|0001';
const SHARED = 'M00000320261216000105QZC4A8SQPKAJU';

describe('issuedLotUnitOf', () => {
  it('LOT 유형이 자재일 때만 생산 LOT 과 모양이 같은 번호를 가린다', () => {
    expect(issuedLotUnitOf({ lotNo: SHARED, lotTypeCode: 'MATERIAL' })).toBe('box');
    expect(issuedLotUnitOf({ lotNo: `${SHARED}-S2`, lotTypeCode: 'MATERIAL' })).toBe('smallPack');
    expect(issuedLotUnitOf({ lotNo: SHARED, lotTypeCode: 'PRODUCTION' })).toBeNull();
    expect(issuedLotUnitOf({ lotNo: SHARED })).toBeNull();
    expect(issuedLotUnitOf({ lotNo: INBOUND })).toBe('box');
  });
});

describe('PopLotNo', () => {
  it.each([INBOUND, SHARED])('번호 %s 옆에 종류를 적고, 종류가 없으면 번호만 적는다', (lotNo) => {
    const { rerender } = render(<PopLotNo lotNo={lotNo} unit="box" />);
    expect(screen.getByText('박스')).toBeInTheDocument();

    rerender(<PopLotNo lotNo={lotNo} />);
    expect(screen.queryByText('박스')).toBeNull();
  });
});
