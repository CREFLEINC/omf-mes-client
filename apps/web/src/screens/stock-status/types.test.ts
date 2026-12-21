import type { components } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import {
  sameNumberTransactionFixtures,
  transactionDetailResponse,
  transactionFixtures,
  transactionLineFixtures,
  transactionResponseFixtures,
} from './fixtures';
import {
  toBalanceView,
  toLotDetailView,
  toRowKey,
  toTransactionDetailView,
  toTransactionRowKey,
  toTransactionView,
  type TransactionView,
} from './types';

type InventoryBalanceResponse = components['schemas']['InventoryBalance'];
type LotDetailResponse = components['schemas']['LotDetailResponse'];

const MINIMAL: InventoryBalanceResponse = {
  groupBy: 'ITEM',
  itemId: 9301,
  ownershipTypeCode: 'SAMPLE_OWN_A',
  onHandQty: 10,
  reservedQty: 2,
  pickedQty: 1,
  blockedQty: 0,
  inTransitQty: 0,
  availableQty: 7,
  uomId: 9501,
};

describe('toBalanceView — 응답을 화면 타입으로 옮기는 유일한 지점', () => {
  it('빠진 선택 필드를 전부 null로 모은다', () => {
    const view = toBalanceView(MINIMAL);

    expect(view.inventoryBalanceId).toBeNull();
    expect(view.warehouseId).toBeNull();
    expect(view.locationId).toBeNull();
    expect(view.lotId).toBeNull();
    expect(view.qualityStatusCode).toBeNull();
    expect(view.inventoryStatusCode).toBeNull();
    expect(view.ownerPartnerId).toBeNull();
    expect(view.lastTransactionAt).toBeNull();
  });

  it('null로 온 선택 필드도 null이다', () => {
    const view = toBalanceView({ ...MINIMAL, lotId: null, ownerPartnerId: null });

    expect(view.lotId).toBeNull();
    expect(view.ownerPartnerId).toBeNull();
  });

  it('값이 있는 선택 필드는 그대로 옮긴다', () => {
    const view = toBalanceView({
      ...MINIMAL,
      groupBy: 'LOT',
      lotId: 9401,
      locationId: 9201,
      warehouseId: 9101,
      ownerPartnerId: 9601,
      qualityStatusCode: 'SAMPLE_Q_A',
      inventoryStatusCode: 'AVAILABLE',
      lastTransactionAt: '2026-08-06T09:12:00+09:00',
    });

    expect(view.groupBy).toBe('LOT');
    expect(view.lotId).toBe(9401);
    expect(view.locationId).toBe(9201);
    expect(view.warehouseId).toBe(9101);
    expect(view.ownerPartnerId).toBe(9601);
    expect(view.qualityStatusCode).toBe('SAMPLE_Q_A');
    expect(view.inventoryStatusCode).toBe('AVAILABLE');
    expect(view.lastTransactionAt).toBe('2026-08-06T09:12:00+09:00');
  });

  it('수량 다섯을 그대로 옮긴다', () => {
    const view = toBalanceView({
      ...MINIMAL,
      onHandQty: -4,
      reservedQty: 2,
      pickedQty: 1,
      blockedQty: 3,
      availableQty: 99,
    });

    expect(view.onHandQty).toBe(-4);
    expect(view.reservedQty).toBe(2);
    expect(view.pickedQty).toBe(1);
    expect(view.blockedQty).toBe(3);
    expect(view.availableQty).toBe(99);
  });

  it('보류 LOT 수는 없으면 null이고 0이면 0이다', () => {
    expect(toBalanceView(MINIMAL).heldLotCount).toBeNull();
    expect(toBalanceView({ ...MINIMAL, heldLotCount: 0 }).heldLotCount).toBe(0);
    expect(toBalanceView({ ...MINIMAL, heldLotCount: 2 }).heldLotCount).toBe(2);
  });
});

describe('toRowKey — 표의 행 식별자', () => {
  it('묶인 줄끼리 서로 다른 키를 만든다', () => {
    const first = toRowKey(toBalanceView({ ...MINIMAL, groupBy: 'LOT', lotId: 9401 }));
    const second = toRowKey(toBalanceView({ ...MINIMAL, groupBy: 'LOT', lotId: 9402 }));

    expect(first).not.toBe(second);
  });

  it('같은 품목이라도 상태·소유가 다르면 키가 다르다', () => {
    const owned = toRowKey(toBalanceView({ ...MINIMAL, ownershipTypeCode: 'SAMPLE_OWN_A' }));
    const consigned = toRowKey(toBalanceView({ ...MINIMAL, ownershipTypeCode: 'SAMPLE_OWN_B' }));
    const qualified = toRowKey(toBalanceView({ ...MINIMAL, qualityStatusCode: 'SAMPLE_Q_A' }));

    expect(owned).not.toBe(consigned);
    expect(owned).not.toBe(qualified);
  });

  it('같은 조합이면 같은 키다', () => {
    expect(toRowKey(toBalanceView(MINIMAL))).toBe(toRowKey(toBalanceView(MINIMAL)));
  });
});

const MINIMAL_LOT_DETAIL: LotDetailResponse = {
  lot: {
    lotId: 9401,
    lotNo: 'SAMPLE-LOT-0001',
    itemId: 9301,
    lotTypeCode: 'SAMPLE_LOT_T_A',
    plantId: 9001,
    initialQty: 150,
    uomId: 9501,
    sourceTypeCode: 'SAMPLE_SRC_A',
    sourceId: 9701,
    statusCode: 'SAMPLE_LOT_S_A',
  },
  externalIdentifiers: [],
  holds: [],
};

describe('toLotDetailView — LOT 상세를 화면 타입으로 옮긴다', () => {
  it('빠진 선택 필드를 전부 null로 모은다', () => {
    const { lot } = toLotDetailView(MINIMAL_LOT_DETAIL);

    expect(lot.manufacturedAt).toBeNull();
    expect(lot.expiryDate).toBeNull();
    expect(lot.remarks).toBeNull();
  });

  it('null로 온 선택 필드도 null이다', () => {
    const { lot } = toLotDetailView({
      ...MINIMAL_LOT_DETAIL,
      lot: { ...MINIMAL_LOT_DETAIL.lot, expiryDate: null, remarks: null },
    });

    expect(lot.expiryDate).toBeNull();
    expect(lot.remarks).toBeNull();
  });

  it('값이 있는 필드는 그대로 옮긴다', () => {
    const { lot } = toLotDetailView({
      ...MINIMAL_LOT_DETAIL,
      lot: {
        ...MINIMAL_LOT_DETAIL.lot,
        manufacturedAt: '2026-08-06T09:12:00+09:00',
        expiryDate: '2027-08-06',
        remarks: '합성 비고',
      },
    });

    expect(lot.lotNo).toBe('SAMPLE-LOT-0001');
    expect(lot.lotTypeCode).toBe('SAMPLE_LOT_T_A');
    expect(lot.statusCode).toBe('SAMPLE_LOT_S_A');
    expect(lot.initialQty).toBe(150);
    expect(lot.uomId).toBe(9501);
    expect(lot.manufacturedAt).toBe('2026-08-06T09:12:00+09:00');
    expect(lot.expiryDate).toBe('2027-08-06');
    expect(lot.remarks).toBe('합성 비고');
  });

  it('보류 수량은 없으면 null이고 0이면 0이다', () => {
    const hold = {
      lotHoldId: 9801,
      lotId: 9401,
      reasonCode: 'SAMPLE_HOLD_R_A',
      statusCode: 'SAMPLE_HOLD_S_A',
      heldAt: '2026-08-06T09:12:00+09:00',
    };

    const [whole] = toLotDetailView({ ...MINIMAL_LOT_DETAIL, holds: [hold] }).holds;
    const [zero] = toLotDetailView({
      ...MINIMAL_LOT_DETAIL,
      holds: [{ ...hold, holdQty: 0 }],
    }).holds;
    const [partial] = toLotDetailView({
      ...MINIMAL_LOT_DETAIL,
      holds: [{ ...hold, holdQty: 40, uomId: 9501 }],
    }).holds;

    expect(whole?.holdQty).toBeNull();
    expect(whole?.uomId).toBeNull();
    expect(zero?.holdQty).toBe(0);
    expect(partial?.holdQty).toBe(40);
    expect(partial?.uomId).toBe(9501);
  });

  it('보류의 선택 문구를 null로 모은다', () => {
    const [hold] = toLotDetailView({
      ...MINIMAL_LOT_DETAIL,
      holds: [
        {
          lotHoldId: 9801,
          lotId: 9401,
          reasonCode: 'SAMPLE_HOLD_R_A',
          statusCode: 'SAMPLE_HOLD_S_A',
          heldAt: '2026-08-06T09:12:00+09:00',
        },
      ],
    }).holds;

    expect(hold?.releaseCondition).toBeNull();
    expect(hold?.remarks).toBeNull();
    expect(hold?.reasonCode).toBe('SAMPLE_HOLD_R_A');
  });

  it('외부 식별자의 발급처와 외부 시스템을 null로 모은다', () => {
    const [identifier] = toLotDetailView({
      ...MINIMAL_LOT_DETAIL,
      externalIdentifiers: [
        {
          lotExternalIdentifierId: 9901,
          lotId: 9401,
          identifierTypeCode: 'SAMPLE_EXT_T_A',
          externalIdentifier: 'SAMPLE-EXT-0001',
        },
      ],
    }).externalIdentifiers;

    expect(identifier?.partnerId).toBeNull();
    expect(identifier?.externalSystemCode).toBeNull();
    expect(identifier?.externalIdentifier).toBe('SAMPLE-EXT-0001');
  });

  it('여러 건을 순서 그대로 옮긴다', () => {
    const detail = toLotDetailView({
      ...MINIMAL_LOT_DETAIL,
      holds: [
        {
          lotHoldId: 9801,
          lotId: 9401,
          reasonCode: 'SAMPLE_HOLD_R_A',
          statusCode: 'SAMPLE_HOLD_S_A',
          heldAt: '2026-08-06T09:12:00+09:00',
        },
        {
          lotHoldId: 9802,
          lotId: 9401,
          reasonCode: 'SAMPLE_HOLD_R_B',
          statusCode: 'SAMPLE_HOLD_S_A',
          heldAt: '2026-08-07T09:12:00+09:00',
        },
      ],
    });

    expect(detail.holds.map((hold) => hold.lotHoldId)).toEqual([9801, 9802]);
  });
});

type InventoryTransactionResponse = components['schemas']['InventoryTransaction'];

const MINIMAL_TRANSACTION: InventoryTransactionResponse = {
  inventoryTransactionId: 9901,
  businessDate: '2026-08-06',
  transactionNo: 'SAMPLE-IT-0001',
  transactionTypeCode: 'SAMPLE_TX_T_A',
  plantId: 9001,
  occurredAt: '2026-08-06T09:12:00+09:00',
  recordedAt: '2026-08-06T09:13:00+09:00',
  sourceDocumentTypeCode: 'GOODS_RECEIPT',
  sourceDocumentId: 9021,
  statusCode: 'SAMPLE_TX_S_A',
};

describe('toTransactionView — 이력 한 줄을 옮기는 유일한 지점', () => {
  it('원천 전표 번호와 공장 번호를 담지 않는다', () => {
    const view = toTransactionView(MINIMAL_TRANSACTION);

    expect(Object.keys(view)).not.toContain('sourceDocumentId');
    expect(Object.keys(view)).not.toContain('plantId');
    expect(Object.keys(view)).not.toContain('reversalOfTransactionId');
    expect(view.sourceDocumentTypeCode).toBe('GOODS_RECEIPT');
  });

  it('역처리 대상이 있으면 표식만 참이 된다', () => {
    expect(toTransactionView(MINIMAL_TRANSACTION).isReversal).toBe(false);
    expect(
      toTransactionView({ ...MINIMAL_TRANSACTION, reversalOfTransactionId: 9900 }).isReversal,
    ).toBe(true);
    expect(
      toTransactionView({ ...MINIMAL_TRANSACTION, reversalOfTransactionId: null }).isReversal,
    ).toBe(false);
  });
});

describe('toTransactionDetailView — 거래 상세를 옮기는 유일한 지점', () => {
  it('헤더와 라인을 화면 타입으로 옮긴다', () => {
    const view = toTransactionDetailView(transactionDetailResponse());

    expect(view.transaction.transactionNo).toBe('SAMPLE-IT-0001');
    expect(view.lines).toHaveLength(3);
  });

  it('이동 전후 상태·시점 잔액·소유를 담지 않는다', () => {
    const [line] = toTransactionDetailView(transactionDetailResponse()).lines;

    for (const key of [
      'toQualityStatusCode',
      'toInventoryStatusCode',
      'toQtyAfterTransaction',
      'fromQtyAfterTransaction',
      'ownershipTypeCode',
      'ownerPartnerId',
    ]) {
      expect(Object.keys(line ?? {})).not.toContain(key);
    }

    expect(line?.qty).toBe(120);
  });

  it('빠진 이동 전후 필드를 null로 모은다', () => {
    const [receipt] = toTransactionDetailView(transactionDetailResponse()).lines;

    expect(receipt?.fromWarehouseId).toBeNull();
    expect(receipt?.fromLocationId).toBeNull();
    expect(receipt?.toWarehouseId).toBe(9101);
  });

  it('계약 모양 픽스처를 옮기면 화면 타입 픽스처와 같다', () => {
    expect(toTransactionDetailView(transactionDetailResponse())).toEqual(transactionLineFixtures());
    expect(transactionResponseFixtures.map(toTransactionView)).toEqual(transactionFixtures);
  });
});

describe('toTransactionRowKey — 이력 표의 행 식별자', () => {
  it('번호가 같아도 영업일이 다르면 키가 다르다', () => {
    const [first, second] = sameNumberTransactionFixtures;

    expect(first?.inventoryTransactionId).toBe(second?.inventoryTransactionId);
    expect(first?.businessDate).not.toBe(second?.businessDate);

    expect(toTransactionRowKey(first as TransactionView)).not.toBe(
      toTransactionRowKey(second as TransactionView),
    );
  });

  it('같은 줄은 같은 키다', () => {
    const [first] = sameNumberTransactionFixtures;

    expect(toTransactionRowKey(first as TransactionView)).toBe(
      toTransactionRowKey({ ...(first as TransactionView) }),
    );
  });

  it('영업일과 번호를 함께 잇는다', () => {
    expect(toTransactionRowKey(transactionFixtures[0] as TransactionView)).toBe('2026-08-06:9901');
  });
});
