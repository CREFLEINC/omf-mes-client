import { describe, expect, it } from 'vitest';

import { parseScannedCode } from './qr-payload';

const PAYLOAD = 'OMF-GIL|17|GI-20260916-0001|1';

describe('스캔값 가르기', () => {
  it('출고 QR 이면 라인 식별자·출고번호·라인번호를 읽는다', () => {
    expect(parseScannedCode(PAYLOAD)).toEqual({
      kind: 'issueLine',
      goodsIssueLineId: 17,
      goodsIssueNo: 'GI-20260916-0001',
      lineNo: 1,
    });
  });

  it('대차 라벨이면 대차 식별자를 읽는다', () => {
    expect(parseScannedCode('OMF-CART|501|PK-7|1')).toEqual({ kind: 'cart', pickingCartId: 501 });
  });

  it('앞뒤 공백을 흘린다', () => {
    expect(parseScannedCode(`  ${PAYLOAD}  `)).toMatchObject({ goodsIssueLineId: 17 });
  });

  it('접두어가 없으면 출고번호로 본다', () => {
    expect(parseScannedCode('GI-20260916-0001')).toEqual({
      kind: 'issueNo',
      goodsIssueNo: 'GI-20260916-0001',
    });
  });

  it('자재 LOT 번호를 대면 출고번호 경로로 흘러간다', () => {
    expect(parseScannedCode('SEED-S230-0003')).toEqual({
      kind: 'issueNo',
      goodsIssueNo: 'SEED-S230-0003',
    });
  });

  it('라인 식별자가 숫자가 아니면 출고번호로 되돌아간다', () => {
    expect(parseScannedCode('OMF-GIL|x|GI-20260916-0001|1')).toEqual({
      kind: 'issueNo',
      goodsIssueNo: 'GI-20260916-0001',
    });
  });

  it('라인 식별자가 0 이나 음수면 출고번호로 되돌아간다', () => {
    expect(parseScannedCode('OMF-GIL|0|GI-20260916-0001|1')).toMatchObject({ kind: 'issueNo' });
    expect(parseScannedCode('OMF-GIL|-3|GI-20260916-0001|1')).toMatchObject({ kind: 'issueNo' });
  });

  it('라인번호가 없어도 라인 식별자로 받는다', () => {
    expect(parseScannedCode('OMF-GIL|17|GI-20260916-0001')).toEqual({
      kind: 'issueLine',
      goodsIssueLineId: 17,
      goodsIssueNo: 'GI-20260916-0001',
      lineNo: null,
    });
  });

  it('다른 접두어는 출고 QR 이 아니다', () => {
    expect(parseScannedCode('L1|NEW|A5C1M50101|SEED-0001|100')).toMatchObject({ kind: 'issueNo' });
  });

  it('묶음 라벨은 줄 라벨과 따로 구분한다', () => {
    expect(parseScannedCode(' OMF-GIB|17|GI-20260916-0001|1 ')).toEqual({
      kind: 'issueBundle',
      goodsIssueLineId: 17,
      goodsIssueNo: 'GI-20260916-0001',
      lineNo: 1,
    });
  });

  it('묶음 라벨의 라인 식별자가 숫자가 아니면 출고번호로 되돌아간다', () => {
    expect(parseScannedCode('OMF-GIB|x|GI-20260916-0001|1')).toEqual({
      kind: 'issueNo',
      goodsIssueNo: 'GI-20260916-0001',
    });
  });

  it('빈 값은 빈 출고번호가 된다', () => {
    expect(parseScannedCode('   ')).toEqual({ kind: 'issueNo', goodsIssueNo: '' });
  });
});
