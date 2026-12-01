import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { lotProgress, scheduleLine } from './fixtures';
import {
  inboundLotShareText,
  LotDetailCell,
  lotLocation,
  LotNoCell,
  LotPlaceCell,
  lotReceivedOn,
  lotWholeQty,
  packageText,
} from './lot-row';
import { inboundLotShares, lotRowQtyOf } from './stage';
import type { InboundLotProgress } from './types';

const t = messages.inboundSchedule;

describe('lotReceivedOn — LOT 줄 입하일은 공장 달력이다', () => {
  it('공장 새벽(UTC 전날 밤)에 들어온 LOT 은 공장 날짜로 보인다', () => {
    const lot = lotProgress({ receiptDatetime: '2026-10-20T18:30:00.000Z', inspection: null });

    expect(lotReceivedOn(lot)).toBe(t.lot.receivedOn('2026.10.21'));
  });

  it('offset 이 다른 값도 같은 순간이면 같은 공장 날짜다', () => {
    const lot = lotProgress({ receiptDatetime: '2026-10-21T02:30:00+09:00', inspection: null });

    expect(lotReceivedOn(lot)).toBe(t.lot.receivedOn('2026.10.21'));
  });
});

describe('lotWholeQty — 줄의 일부만 이 발주로 온 LOT 줄(초과분 연결)', () => {
  it('이 발주 몫이 줄 전체와 다르면 줄 전체 수량을 낸다', () => {
    const lot = lotProgress({ receivedQty: 1425, allocatedQty: 100, uomCode: 'KG' });

    expect(lotWholeQty(lot)).toBe(t.lot.evidence.wholeQty('1,425', 'KG'));
  });

  it('줄 전체가 이 발주 몫이면 내지 않는다', () => {
    expect(lotWholeQty(lotProgress({ receivedQty: 60, allocatedQty: 60 }))).toBeNull();
  });
});

describe('G2 M2 W-01-09 LOT 줄 「입하 수량」', () => {
  it('새 흐름 LOT 줄은 그 자재 관리 LOT 수량 — 입하 LOT 전체 배정 몫을 되풀이하지 않는다', () => {
    const lot = lotProgress({
      inboundLotId: 9901,
      inboundLotNo: 'IL-20261112-0001',
      receivedQty: 1000,
      allocatedQty: 2600,
    });

    expect(lotRowQtyOf(lot)).toBe(1000);
    expect(lotWholeQty(lot)).toBeNull();
  });

  it('이전 데이터 · 입하 LOT 없는 줄은 지금처럼 이 발주로 온 몫', () => {
    expect(
      lotRowQtyOf(
        lotProgress({ inboundLotNo: 'IL-MIG-SAMPLE-0001', receivedQty: 50, allocatedQty: 30 }),
      ),
    ).toBe(30);
    expect(
      lotRowQtyOf(lotProgress({ inboundLotNo: null, receivedQty: 50, allocatedQty: 30 })),
    ).toBe(30);
  });
});

describe('FR-035 W-01-09 LOT 줄 · 라인의 입하 LOT', () => {
  const renderCell = (lot: InboundLotProgress, canOpenWorkRecord: boolean) =>
    render(
      createElement(MemoryRouter, null, createElement(LotDetailCell, { lot, canOpenWorkRecord })),
    );

  it('자재 관리 LOT 줄에 패키징과 입하일을 보이고, 입하 LOT 번호는 되풀이하지 않는다', () => {
    renderCell(
      lotProgress({
        inboundLotId: 9901,
        inboundLotNo: 'IL-20261112-0001',
        package: {
          uomId: 8601,
          uomCode: 'SAMPLE-BAG',
          uomName: '합성 봉지',
          count: 10,
          qtyPerPackage: 100,
        },
      }),
      false,
    );

    expect(screen.getByText(t.lot.package('합성 봉지', '10', '100'))).toBeInTheDocument();
    expect(screen.getByText(t.lot.receivedOn('2026.10.20'))).toBeInTheDocument();
    /* 입하 LOT 번호는 라인 줄의 몫 글에 있다 — LOT 줄마다 적지 않는다(사용자 결정 2026-12-01). */
    expect(screen.queryByText(/IL-20261112-0001/)).toBeNull();
  });

  it('검사 결과 · 검사 의뢰 번호 · 입고 전표 번호 · 적치일은 LOT 줄에 적지 않는다', () => {
    renderCell(
      lotProgress({
        inspection: {
          inspectionRequestId: 7601,
          inspectionRequestNo: 'SAMPLE-IQ-0001',
          statusCode: 'COMPLETED',
          requestedAt: '2026-10-20T03:00:00.000Z',
          judgmentCode: 'ACCEPTED',
          judgedAt: '2026-10-21T17:10:00.000Z',
        },
        goodsReceipt: {
          goodsReceiptId: 7811,
          goodsReceiptNo: 'SAMPLE-GR-0001',
          receiptDatetime: '2026-10-22T11:00:00+09:00',
          statusCode: 'POSTED',
        },
      }),
      false,
    );

    expect(screen.queryByText(/SAMPLE-IQ-0001/)).toBeNull();
    expect(screen.queryByText(/SAMPLE-GR-0001/)).toBeNull();
    expect(screen.queryByText(/2026\.10\.22/)).toBeNull();
  });

  it('라벨 미부착 줄은 패키징 자리에 입하번호를 보인다', () => {
    renderCell(
      lotProgress({ lotId: null, lotNo: null, lotStatusCode: null, stageCode: 'LABEL_PENDING' }),
      false,
    );

    expect(
      screen.getByText(t.lot.evidence.receiptNo(lotProgress().inboundReceiptNo)),
    ).toBeInTheDocument();
  });

  it('FR-035 패키징 단위 이름이 없으면 코드로 보인다', () => {
    expect(
      /* 생성 계약은 이름을 늘 싣는다 — 이름이 빠진 응답(계약 밖)에도 코드로 보이는지 지킨다. */
      packageText({
        uomId: 8601,
        uomCode: 'SAMPLE-BAG',
        uomName: null as unknown as string,
        count: 2,
        qtyPerPackage: 50,
      }),
    ).toBe(t.lot.package('SAMPLE-BAG', '2', '50'));
  });

  it('FR-035 새 흐름 입하 LOT 은 W-01-16 을 그 입하 LOT 을 연 채로 여는 링크가 선다', () => {
    renderCell(lotProgress({ inboundLotId: 9901, inboundLotNo: 'IL-20261112-0001' }), true);

    expect(screen.getByRole('link', { name: t.lot.workRecordLink })).toHaveAttribute(
      'href',
      '/logistics/inbound-work-record?open=9901',
    );
  });

  it('FR-035 W-01-16 권한이 없으면 매칭 조정을 세우지 않는다 — 갈 수 없는 곳을 글로 알리지 않는다', () => {
    renderCell(lotProgress({ inboundLotId: 9901, inboundLotNo: 'IL-20261112-0001' }), false);

    expect(screen.queryByText(t.lot.workRecordLink)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('FR-035 이전 데이터 입하 LOT(IL-MIG-…)에는 매칭 조정 안내를 두지 않는다', () => {
    renderCell(lotProgress({ inboundLotId: 9902, inboundLotNo: 'IL-MIG-SAMPLE-0001' }), true);

    expect(screen.queryByText(t.lot.workRecordLink)).toBeNull();
  });

  it('FR-035 입하 LOT 이 없는 줄에는 매칭 조정이 없다', () => {
    renderCell(lotProgress(), true);

    expect(screen.queryByRole('link')).toBeNull();
  });

  it('FR-035 라인의 입하 LOT 몫 — 마감한 입하 LOT 은 매칭 수량, 마감 전은 「입하 중」', () => {
    const line = scheduleLine({
      receivingInboundLots: [
        { inboundLotId: 9903, inboundLotNo: 'IL-20261112-0003', receivedQty: 40 },
      ],
    });
    const lots = [
      lotProgress({
        inboundLotId: 9901,
        inboundLotNo: 'IL-20261112-0001',
        allocatedQty: 30,
        receivedQty: 50,
      }),
      /* 같은 입하 LOT 의 둘째 자재 관리 LOT — 몫은 입하 LOT 단위라 한 번만 센다. */
      lotProgress({
        lotId: 7709,
        inboundLotId: 9901,
        inboundLotNo: 'IL-20261112-0001',
        allocatedQty: 30,
        receivedQty: 50,
      }),
      lotProgress({ lotId: 7710, inboundLotId: null, inboundLotNo: null }),
    ];

    expect(inboundLotShares(line, lots).map(inboundLotShareText)).toEqual([
      t.lot.shareAllocated('IL-20261112-0001', '30', 'SAMPLE-EA'),
      t.lot.shareReceiving('IL-20261112-0003'),
    ]);
  });

  it('FR-035 같은 입하 LOT 이 매칭 몫과 입하 중에 다 오면 매칭 몫만 남긴다', () => {
    const line = scheduleLine({
      receivingInboundLots: [
        { inboundLotId: 9901, inboundLotNo: 'IL-20261112-0001', receivedQty: 50 },
      ],
    });
    const lots = [
      lotProgress({ inboundLotId: 9901, inboundLotNo: 'IL-20261112-0001', allocatedQty: 30 }),
    ];

    expect(inboundLotShares(line, lots)).toHaveLength(1);
    expect(inboundLotShares(line, lots)[0]?.kind).toBe('allocated');
  });
});

/* omf-all-around#268 — 적치 위치도 다른 화면과 같은 「코드 · 별칭」 표기. */
describe('lotLocation — 적치 위치 표기', () => {
  const putaway = (location: { code: string | null; name: string | null; alias: string | null }) =>
    lotProgress({
      putaway: {
        putawayTaskId: 1,
        putawayTaskNo: 'SAMPLE-PT-0009',
        statusCode: 'COMPLETED',
        locationCode: location.code,
        locationName: location.name,
        locationAliasName: location.alias,
        completedAt: '2026-10-19T13:00:00+09:00',
      },
    });

  it('별칭이 있으면 「코드 · 별칭」', () => {
    expect(lotLocation(putaway({ code: 'Z01-R001', name: 'R001', alias: 'A열 1번 랙' }))).toBe(
      'Z01-R001 · A열 1번 랙',
    );
  });

  it('별칭이 없으면 「코드 · 이름」, 이름이 코드와 같으면 코드만', () => {
    expect(lotLocation(putaway({ code: 'SAMPLE-A-01', name: '합성 위치 가', alias: null }))).toBe(
      'SAMPLE-A-01 · 합성 위치 가',
    );
    expect(lotLocation(putaway({ code: 'Z01', name: 'Z01', alias: null }))).toBe('Z01');
  });

  it('아직 적치 전이면 빈 칸', () => {
    expect(lotLocation(putaway({ code: null, name: null, alias: null }))).toBe('');
  });
});

describe('LotNoCell — LOT 번호 칸', () => {
  it('끝 번호가 있으면 「…0001」로 적고, 번호 전체는 접근 이름에 남긴다', () => {
    render(
      createElement(LotNoCell, {
        lot: lotProgress({ lotNo: 'SAMPLE-ITEM|50000|261130|SAMPLE-SUP|0001' }),
        shortNo: '0001',
      }),
    );

    expect(screen.getByText(t.lot.shortNo('0001'))).toBeInTheDocument();
    expect(screen.getByLabelText('SAMPLE-ITEM|50000|261130|SAMPLE-SUP|0001')).toBeInTheDocument();
  });

  it('줄일 수 없는 번호는 전체를 적는다', () => {
    render(createElement(LotNoCell, { lot: lotProgress({ lotNo: 'SAMPLE|LOT|0001' }) }));

    expect(screen.getByText('SAMPLE|LOT|0001')).toBeInTheDocument();
  });

  it('라벨 미부착 줄은 번호 자리에 「라벨 미부착」', () => {
    render(createElement(LotNoCell, { lot: lotProgress({ lotId: null, lotNo: null }) }));

    expect(screen.getByText(t.lot.labelMissing)).toBeInTheDocument();
  });
});

describe('LotPlaceCell — 창고 칸의 LOT 줄', () => {
  const renderPlace = (lot: InboundLotProgress) => render(createElement(LotPlaceCell, { lot }));

  it('자리가 없으면 다음 할 일, 불합격 LOT 에는 「불량」 칩이 함께 선다', () => {
    renderPlace(
      lotProgress({
        stageCode: 'PUTAWAY_PENDING',
        nextActionCode: 'PUTAWAY',
        lotStatusCode: 'DEFECTIVE',
      }),
    );

    expect(screen.getByText(t.lot.putawayOnPda)).toBeInTheDocument();
    expect(screen.getByText(t.lot.defective)).toBeInTheDocument();
  });

  it('보류 줄은 보류 사유를 보인다', () => {
    renderPlace(
      lotProgress({
        stageCode: 'INSPECTION_HELD',
        nextActionCode: null,
        blockedReasons: [{ code: 'SAMPLE_HOLD', name: '합성 보류 사유' }],
      }),
    );

    expect(screen.getByText('합성 보류 사유')).toBeInTheDocument();
  });

  it('자리가 있으면 그 위치를 보이고 다음 할 일은 적지 않는다', () => {
    renderPlace(
      lotProgress({
        nextActionCode: 'PUTAWAY',
        putaway: {
          putawayTaskId: 1,
          putawayTaskNo: 'SAMPLE-PT-0009',
          statusCode: 'COMPLETED',
          locationCode: 'SAMPLE-A-01',
          locationName: '합성 위치 가',
          locationAliasName: null,
          completedAt: '2026-10-19T13:00:00+09:00',
        },
      }),
    );

    expect(screen.getByText('SAMPLE-A-01 · 합성 위치 가')).toBeInTheDocument();
    expect(screen.queryByText(t.lot.putawayOnPda)).toBeNull();
  });

  it('할 일도 사유도 없는 줄은 빈 칸', () => {
    const { container } = renderPlace(lotProgress({ nextActionCode: null, blockedReasons: [] }));

    expect(container).toBeEmptyDOMElement();
  });
});
