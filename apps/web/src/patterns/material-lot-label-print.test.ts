import { describe, expect, it } from 'vitest';

import {
  NO_SHELL_REASON,
  materialLotLabelFieldsOf,
  printMaterialLotLabel,
  toDocumentIssueBody,
  toPrintReportBody,
} from './material-lot-label-print';
import { LabelOverflowError } from './label/sheet';
import type { RenditionShell } from './pop-print';

describe('toDocumentIssueBody — 발행 기록', () => {
  it('대상은 고른 LOT 하나이고 대상 식별자와 LOT 식별자가 같다', () => {
    const body = toDocumentIssueBody({
      lotId: 9001,
      printerName: null,
      reissueReasonCode: null,
    });

    expect(body.targets).toEqual([{ targetTypeCode: 'LOT', targetId: 9001, lotId: 9001 }]);
  });

  it('⛔ 단말 번호를 싣지 않는다 — 계약에서 삭제됐고 서버가 토큰에서 푼다', () => {
    const body = toDocumentIssueBody({
      lotId: 9001,
      printerName: 'syn-label-printer',
      reissueReasonCode: null,
    });

    expect(body).not.toHaveProperty('terminalId');
  });

  it('신규 발행에는 재발행 사유를 붙이지 않는다 — 붙으면 이력이 거짓이 된다', () => {
    const body = toDocumentIssueBody({
      lotId: 9001,
      printerName: null,
      reissueReasonCode: null,
    });

    expect(body).not.toHaveProperty('reissueReasonCode');
  });

  it('재인쇄에는 사유를 싣는다 — 회차가 2 이상이면 없을 때 422다', () => {
    const body = toDocumentIssueBody({
      lotId: 9001,
      printerName: null,
      reissueReasonCode: 'SYN_REISSUE_01',
    });

    expect(body.reissueReasonCode).toBe('SYN_REISSUE_01');
  });

  it('프린터를 고르지 않았으면 키를 싣지 않는다 — 서버 기본값에 맡긴다', () => {
    const body = toDocumentIssueBody({
      lotId: 9001,
      printerName: null,
      reissueReasonCode: null,
    });

    expect(body).not.toHaveProperty('printerName');
  });
});

describe('toPrintReportBody — 인쇄 결과 보고', () => {
  it('사유가 없으면 성공 보고다', () => {
    expect(toPrintReportBody(null)).toEqual({ outcome: 'SUCCEEDED' });
  });

  it('⛔ 실패는 사유와 «함께» 보고한다 — 사유 없는 FAILED는 422다', () => {
    expect(toPrintReportBody('프린터가 응답하지 않습니다.')).toEqual({
      outcome: 'FAILED',
      failureReason: '프린터가 응답하지 않습니다.',
    });
  });
});

describe('printMaterialLotLabel — 셸 인쇄', () => {
  const BYTES = new Uint8Array([1, 2, 3]);
  const shellOf = (save: RenditionShell['save']): RenditionShell => ({ save });

  it('US2-2 셸 통로가 없으면 보내지 않고 실패 사유를 돌려준다 — 성공으로 보고하지 않게', async () => {
    await expect(printMaterialLotLabel(null, BYTES, 'lot-1')).resolves.toBe(NO_SHELL_REASON);
  });

  it('US2-2 보내면 null 이고, 고른 프린터가 있을 때만 다섯째 인자로 싣는다', async () => {
    const calls: unknown[][] = [];
    const shell = shellOf(async (...args) => {
      calls.push(args);

      return '/tmp/lot-1.tspl';
    });

    await expect(printMaterialLotLabel(shell, BYTES, 'lot-1')).resolves.toBeNull();
    await expect(printMaterialLotLabel(shell, BYTES, 'lot-2', 'syn-printer')).resolves.toBeNull();

    expect(calls.map((args) => [args[1], args[3], args.length, args[4]])).toEqual([
      ['lot-1', 'tspl', 4, undefined],
      ['lot-2', 'tspl', 5, 'syn-printer'],
    ]);
  });

  it('US2-2 ⛔ 셸이 실패해도 던지지 않고 사유를 돌려준다 — 결과 보고에 실린다', async () => {
    const shell = shellOf(() => Promise.reject(new Error('프린터가 응답하지 않습니다.')));

    await expect(printMaterialLotLabel(shell, BYTES, 'lot-1')).resolves.toBe(
      '프린터가 응답하지 않습니다.',
    );
  });
});

describe('materialLotLabelFieldsOf — 라벨 수량 (omf-all-around#407)', () => {
  const lot = {
    itemCode: 'SYN-ITEM-A',
    itemName: '합성 자재',
    lotNo: 'SYN-ITEM-A|300|261117|100330|0001',
    lotQty: 300,
    uomCode: 'EA',
    supplierCode: null,
    supplierName: null,
    package: { uomId: 1, uomCode: 'BAG', uomName: '봉지', count: 3, qtyPerPackage: 100 },
  };

  it('부분 출고로 떼어 낸 LOT 은 남은 수량을 찍고 패키징 줄을 뺀다 — LOT 번호는 그대로', () => {
    const fields = materialLotLabelFieldsOf({ ...lot, labelQty: 200 }, 2);

    expect(fields).toMatchObject({ qty: 200, lotNo: lot.lotNo, packing: null, qtyKind: 'current' });
  });

  it('떼어 낸 적 없는 LOT 은 처음 수량(INITIAL QTY)과 패키징 그대로다', () => {
    expect(materialLotLabelFieldsOf({ ...lot, labelQty: 300 }, 1)).toMatchObject({
      qty: 300,
      qtyKind: 'initial',
    });
    expect(materialLotLabelFieldsOf(lot, 1).packing).not.toBeNull();
  });
});

describe('materialLotLabelFieldsOf — 12-04 규격 칸', () => {
  const lot = {
    itemCode: 'SYN-ITEM-A',
    itemName: '합성 자재',
    lotNo: 'SYN-ITEM-A|300|261117|100330|0001',
    lotQty: 300,
    uomCode: 'EA',
    supplierCode: '100330',
    supplierName: 'SYN SUPPLIER',
    package: null,
  };

  it('일시는 LOT 생성 일시를 공장 시각으로, 공급사 LOT 은 받은 그대로 싣는다', () => {
    expect(
      materialLotLabelFieldsOf(
        { ...lot, createdAt: '2026-11-23T02:12:00Z', supplierLotNo: 'SYN-SUP-LOT-01' },
        1,
      ),
    ).toMatchObject({
      createdAt: '2026-11-23 09:12',
      supplierLotNo: 'SYN-SUP-LOT-01',
      supplier: 'SYN SUPPLIER (100330)',
    });
  });

  it('⛔ 모르는 값은 null — 칸째 빼고 값을 지어내지 않는다', () => {
    expect(materialLotLabelFieldsOf(lot, 1)).toMatchObject({
      createdAt: null,
      supplierLotNo: null,
    });
  });

  it('자재를 쓸 생산라인은 받았을 때만 싣는다', () => {
    expect(materialLotLabelFieldsOf({ ...lot, lineCodes: ['WC910'] }, 1).lineCodes).toEqual([
      'WC910',
    ]);
    expect(materialLotLabelFieldsOf(lot, 1)).not.toHaveProperty('lineCodes');
  });
});

describe('printMaterialLotLabel — 걸린 라벨지로 짜기', () => {
  const shellOf = (save: RenditionShell['save']): RenditionShell => ({ save });

  it('함수를 넘기면 라벨지를 읽어(셸 밖이면 null) 짠 바이트를 보낸다', async () => {
    const sent: Uint8Array[] = [];
    const shell = shellOf(async (bytes) => {
      sent.push(bytes);

      return '/tmp/lot-1.tspl';
    });
    const seen: unknown[] = [];

    await expect(
      printMaterialLotLabel(
        shell,
        (paper) => {
          seen.push(paper);

          return new Uint8Array([7]);
        },
        'lot-1',
      ),
    ).resolves.toBeNull();
    expect(seen).toEqual([null]);
    expect(sent).toEqual([new Uint8Array([7])]);
  });

  it('⛔ 칸에 들지 않는 라벨은 보내지 않고 사유를 인쇄 실패로 돌려준다', async () => {
    const sent: unknown[] = [];
    const shell = shellOf(async (bytes) => {
      sent.push(bytes);

      return '/tmp/lot-1.tspl';
    });

    await expect(
      printMaterialLotLabel(
        shell,
        () => {
          throw new LabelOverflowError(['LOT 번호']);
        },
        'lot-1',
      ),
    ).resolves.toContain('LOT 번호');
    expect(sent).toEqual([]);
  });
});
