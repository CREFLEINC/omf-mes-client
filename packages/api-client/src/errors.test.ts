import { describe, expect, it } from 'vitest';

import {
  NETWORK_ERROR,
  isForbidden,
  isTransientStatus,
  isUnauthenticated,
  normalizeApiError,
} from './errors';

describe('normalizeApiError', () => {
  it('409 + ConflictResponse는 저장 충돌로 정규화한다 — 재로드하면 풀린다', () => {
    const result = normalizeApiError(409, {
      conflictCause: 'erpSync',
      message: 'ERP 재동기화로 원본이 갱신됐습니다',
    });
    expect(result).toEqual({
      kind: 'conflict',
      status: 409,
      cause: 'erpSync',
      message: 'ERP 재동기화로 원본이 갱신됐습니다',
    });
  });

  it.each(['user', 'erpSync', 'workerLease'] as const)(
    '409 + conflictCause=%s 는 그 원인 그대로 보존한다 — 통보 221',
    (cause) => {
      const result = normalizeApiError(409, { conflictCause: cause, message: '충돌' });

      expect(result).toEqual({ kind: 'conflict', status: 409, cause, message: '충돌' });
      expect(
        normalizeApiError(409, {
          conflictCause: cause,
          message: '충돌',
          meta: { reasonCode: 'NO_STOCK' },
        }),
      ).toMatchObject({ kind: 'conflict', reasonCode: 'NO_STOCK' });
    },
  );

  it('409에서 업무 코드를 원인과 «함께» 보존한다 — 통보 221·222', () => {
    expect(
      normalizeApiError(409, {
        code: 'ALREADY_REINSTATED',
        conflictCause: 'user',
        message: '이미 재등록된 건입니다',
      }),
    ).toEqual({
      kind: 'conflict',
      status: 409,
      cause: 'user',
      code: 'ALREADY_REINSTATED',
      message: '이미 재등록된 건입니다',
    });
  });

  it('여러 줄 등록의 409 는 실패한 줄 번호(meta.itemIndex)를 보존한다', () => {
    expect(
      normalizeApiError(409, {
        code: 'NOT_SHORT',
        message: '이 품목은 모자라지 않습니다',
        meta: { itemIndex: 2 },
      }),
    ).toEqual({
      kind: 'http',
      status: 409,
      code: 'NOT_SHORT',
      message: '이 품목은 모자라지 않습니다',
      itemIndex: 2,
    });
  });

  it('코드가 없는 충돌에는 code 키를 만들지 않는다', () => {
    expect(
      normalizeApiError(409, { conflictCause: 'workerLease', message: '충돌' }),
    ).not.toHaveProperty('code');
  });

  it('품질 충돌의 구조화된 현재 LOT 상태를 자유 문구와 분리해 보존한다', () => {
    expect(
      normalizeApiError(409, {
        conflictCause: 'user',
        currentLotStatusCode: 'DEFECTIVE',
        message: '합성 충돌 문구',
      }),
    ).toEqual({
      kind: 'conflict',
      status: 409,
      cause: 'user',
      currentLotStatusCode: 'DEFECTIVE',
      message: '합성 충돌 문구',
    });
  });

  it('409인데 충돌 원인이 없으면 원인을 user로 두지 않고 http로 남긴다', () => {
    const result = normalizeApiError(409, {
      currentLotStatusCode: 'SCRAPPED',
      message: '중복',
    });
    expect(result).toEqual({
      kind: 'http',
      status: 409,
      message: '중복',
      currentLotStatusCode: 'SCRAPPED',
    });
  });

  it('업무 충돌의 구조화된 코드를 http 오류에 보존한다', () => {
    const result = normalizeApiError(409, {
      code: 'ALREADY_REINSTATED',
      message: '이미 재등록됐습니다.',
    });

    expect(result).toEqual({
      kind: 'http',
      status: 409,
      code: 'ALREADY_REINSTATED',
      message: '이미 재등록됐습니다.',
    });
  });

  it('STATE_LOCKED 오류는 상태 잠김으로 정규화한다 — 재로드해도 안 풀린다', () => {
    const result = normalizeApiError(400, {
      errors: [
        { scope: 'screen', code: 'STATE_LOCKED', message: '확정된 Rev는 수정할 수 없습니다' },
      ],
    });
    expect(result.kind).toBe('stateLocked');
    if (result.kind === 'stateLocked') {
      expect(result.errors[0]?.message).toBe('확정된 Rev는 수정할 수 없습니다');
    }
  });

  it('US2-5 반제품 남은 수량 초과(409 WIP_QTY_EXCEEDED)는 meta 의 수량을 함께 싣는다 — 다른 거절에는 칸이 없다', () => {
    const errors = [
      {
        scope: 'field',
        field: 'inputQty',
        code: 'WIP_QTY_EXCEEDED',
        message: '남은 수량을 넘습니다 (남은 40)',
      },
    ];

    expect(
      normalizeApiError(409, { errors, meta: { remainingQty: 40, producedQty: 100 } }),
    ).toEqual({
      kind: 'validation',
      status: 409,
      errors,
      wipQty: { remainingQty: 40, producedQty: 100 },
    });
    expect(normalizeApiError(400, { errors })).not.toHaveProperty('wipQty');
    expect(normalizeApiError(409, { errors, meta: { remainingQty: '40' } })).not.toHaveProperty(
      'wipQty',
    );
  });

  it('FR-002 반제품 남은 수량 초과 meta 의 옛 자동 연결·조정(피처 018)도 싣는다', () => {
    const errors = [
      {
        scope: 'field',
        field: 'inputQty',
        code: 'WIP_QTY_EXCEEDED',
        message: '남은 수량을 넘습니다',
      },
    ];

    expect(
      normalizeApiError(409, {
        errors,
        meta: { remainingQty: 12, producedQty: 60, chainedQty: 48, adjustedQty: 0 },
      }),
    ).toMatchObject({
      wipQty: { remainingQty: 12, producedQty: 60, chainedQty: 48, adjustedQty: 0 },
    });
  });

  it('생산계획 한 칸 겹침(409 LINE_SHIFT_OCCUPIED)은 meta 의 칸과 먼저 있는 계획을 싣는다 — 다른 409 에는 칸이 없다', () => {
    const meta = {
      field: 'plannedShiftId',
      productionLineId: 31,
      planDate: '2026-12-03',
      shiftId: 41,
      productionPlanId: 900,
      planNo: 'PP-900',
      productionOrderId: 77,
      productionOrderNo: 'PD-900',
      erpOrderNo: 'ERP-900',
    };
    expect(
      normalizeApiError(409, {
        code: 'LINE_SHIFT_OCCUPIED',
        message: '이미 계획이 있습니다',
        meta,
      }),
    ).toEqual({
      kind: 'http',
      status: 409,
      code: 'LINE_SHIFT_OCCUPIED',
      message: '이미 계획이 있습니다',
      lineShift: meta,
    });
    expect(
      normalizeApiError(409, {
        code: 'LINE_SHIFT_OCCUPIED',
        message: '겹칩니다',
        meta: {
          field: 'plans[1].plannedShiftId',
          otherField: 'plans[0].plannedShiftId',
          shiftId: '41',
        },
      }),
    ).toMatchObject({
      lineShift: { field: 'plans[1].plannedShiftId', otherField: 'plans[0].plannedShiftId' },
    });
    expect(
      normalizeApiError(409, { code: 'VERSION_CONFLICT', message: '판이 다릅니다', meta }),
    ).not.toHaveProperty('lineShift');
  });

  it('한 칸 겹침은 서버가 conflictCause 를 함께 실어도 conflict 로 접지 않는다 — 다시 불러도 안 풀린다(2026-12-02 실서버)', () => {
    const body = {
      code: 'LINE_SHIFT_OCCUPIED',
      conflictCause: 'user',
      message:
        '그 라인·날짜·교대에는 이미 계획(PP-20261208-0001)이 있습니다. 다른 교대나 날짜를 고르세요.',
      meta: {
        erpOrderNo: 'PD260603000037',
        field: 'plannedShiftId',
        planDate: '2026-12-09',
        planNo: 'PP-20261208-0001',
        productionLineId: 152,
        productionOrderId: 154,
        productionOrderNo: 'PD260603000037',
        productionPlanId: 128,
        shiftId: 37,
      },
    };
    expect(normalizeApiError(409, body)).toEqual({
      kind: 'http',
      status: 409,
      code: 'LINE_SHIFT_OCCUPIED',
      message: body.message,
      lineShift: body.meta,
    });
    expect(normalizeApiError(409, { ...body, meta: undefined })).toMatchObject({
      kind: 'conflict',
      code: 'LINE_SHIFT_OCCUPIED',
    });
  });

  it('입하 받기 거부(005)는 rejectedLots 의 줄별 까닭을 함께 싣는다 — 다른 잠김에는 칸이 없다', () => {
    const result = normalizeApiError(409, {
      errors: [
        { scope: 'field', field: 'lots.0', code: 'STATE_LOCKED', message: '폐기된 LOT 입니다.' },
      ],
      rejectedLots: [{ index: 0, lotId: 9, lotNo: 'A|1|0009', reasonCode: 'VOIDED' }],
    });

    expect(result).toEqual({
      kind: 'stateLocked',
      status: 409,
      errors: [
        { scope: 'field', field: 'lots.0', code: 'STATE_LOCKED', message: '폐기된 LOT 입니다.' },
      ],
      rejectedLots: [{ index: 0, lotId: 9, lotNo: 'A|1|0009', reasonCode: 'VOIDED' }],
    });
    expect(
      normalizeApiError(409, {
        errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '잠김' }],
      }),
    ).not.toHaveProperty('rejectedLots');
  });

  it('US4-6 409 충돌의 막는 이유(blockers)를 남기고, 모양이 틀린 줄은 버린다', () => {
    const result = normalizeApiError(409, {
      code: 'COMPLETION_BLOCKED',
      message: '막힘',
      conflictCause: 'user',
      blockers: [
        { code: 'PICKING_SHORT', lineNo: 2 },
        { code: 'REJECTED', lotNo: 'P2611-0003' },
        { lineNo: 3 },
        'x',
      ],
    });

    expect(result).toEqual({
      kind: 'conflict',
      status: 409,
      cause: 'user',
      code: 'COMPLETION_BLOCKED',
      message: '막힘',
      blockers: [
        { code: 'PICKING_SHORT', lineNo: 2 },
        { code: 'REJECTED', lotNo: 'P2611-0003' },
      ],
    });
    expect(normalizeApiError(409, { conflictCause: 'user', message: '' })).not.toHaveProperty(
      'blockers',
    );
  });

  it('Q8 · T026 409 충돌의 거절 값(detail)을 남기고, null 이면 두지 않는다', () => {
    expect(
      normalizeApiError(409, {
        code: 'LOT_ALREADY_RESERVED',
        message: '잡힘',
        conflictCause: 'user',
        detail: 'SR-2611-0042',
      }),
    ).toMatchObject({ kind: 'conflict', code: 'LOT_ALREADY_RESERVED', detail: 'SR-2611-0042' });
    expect(
      normalizeApiError(409, {
        code: 'PUTAWAY_PENDING',
        message: '',
        conflictCause: 'user',
        detail: null,
      }),
    ).not.toHaveProperty('detail');
    expect(
      normalizeApiError(409, { code: 'INVALID_STATE', message: '보류', detail: 'HOLD' }),
    ).toMatchObject({
      kind: 'http',
      code: 'INVALID_STATE',
      detail: 'HOLD',
    });
  });

  it('US2-5 409 충돌의 LOT 이 있는 창고(warehouses)를 남기고, 모양이 틀린 줄은 버린다', () => {
    const result = normalizeApiError(409, {
      code: 'LOT_NOT_IN_LINE_WAREHOUSE',
      message: '이 지시서의 출고 창고에 없는 LOT 입니다.',
      conflictCause: 'user',
      warehouses: [
        {
          warehouseId: 12,
          warehouseCode: 'WH-B',
          warehouseName: '완제품창고 B',
          plantId: 2,
          plantName: '2공장',
        },
        { warehouseId: 13 },
      ],
    });

    expect(result).toMatchObject({
      kind: 'conflict',
      code: 'LOT_NOT_IN_LINE_WAREHOUSE',
      warehouses: [{ warehouseId: 12, warehouseName: '완제품창고 B', plantName: '2공장' }],
    });
    expect(normalizeApiError(409, { conflictCause: 'user', message: '' })).not.toHaveProperty(
      'warehouses',
    );
  });

  it('봉투로 온 오류도 응답 코드를 지고 온다', () => {
    const invalid = normalizeApiError(400, {
      errors: [{ scope: 'screen', code: 'UNIQUE_VIOLATION', message: '이미 있는 값입니다.' }],
    });
    const locked = normalizeApiError(422, {
      errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '잠겼습니다' }],
    });

    expect(invalid.kind === 'validation' ? invalid.status : null).toBe(400);
    expect(locked.kind === 'stateLocked' ? locked.status : null).toBe(422);
  });

  it('필드 오류 목록은 validation으로 정규화하고 scope·field를 보존한다', () => {
    const result = normalizeApiError(400, {
      errors: [
        {
          scope: 'field',
          field: 'warehouseCode',
          code: 'UNIQUE_VIOLATION',
          message: '같은 공장에 이미 있는 창고코드입니다',
          uniqueScope: ['plantId', 'warehouseCode'],
        },
      ],
    });
    expect(result.kind).toBe('validation');
    if (result.kind === 'validation') {
      expect(result.errors[0]?.scope).toBe('field');
      expect(result.errors[0]?.field).toBe('warehouseCode');
      expect(result.errors[0]?.uniqueScope).toEqual(['plantId', 'warehouseCode']);
    }
  });

  it('STATE_LOCKED가 다른 오류와 섞여 있어도 상태 잠김이 우선한다', () => {
    const result = normalizeApiError(400, {
      errors: [
        { scope: 'field', field: 'name', code: 'REQUIRED', message: '필수' },
        { scope: 'screen', code: 'STATE_LOCKED', message: '폐기된 항목입니다' },
      ],
    });
    expect(result.kind).toBe('stateLocked');
  });

  it('오류 본문이 계약 형태가 아니면 http로 남긴다', () => {
    expect(normalizeApiError(500, undefined).kind).toBe('http');
    expect(normalizeApiError(500, 'Internal Server Error').kind).toBe('http');
    expect(normalizeApiError(404, { detail: 'not found' }).kind).toBe('http');
  });

  it.each([500, 502, 503, 504, 429, 408])(
    '%i 은 계약 오류 봉투가 실려 와도 http 로 남기고 상태 코드를 보존한다',
    (status) => {
      const result = normalizeApiError(status, {
        errors: [{ scope: 'screen', code: 'UNAVAILABLE', message: '잠시 뒤 다시 시도하세요' }],
      });

      expect(result).toEqual({ kind: 'http', status });
    },
  );

  it('일시 상태에 STATE_LOCKED 가 실려 와도 상태 잠김으로 접지 않는다', () => {
    const result = normalizeApiError(503, {
      errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '합성 문구' }],
    });

    expect(result).toEqual({ kind: 'http', status: 503 });
  });

  it.each([400, 403, 404, 413, 422, 423])(
    '계약이 오류 봉투를 두는 %i 의 validation 정규화는 그대로다',
    (status) => {
      const result = normalizeApiError(status, {
        errors: [{ scope: 'field', field: 'name', code: 'REQUIRED', message: '필수' }],
      });

      expect(result.kind).toBe('validation');
    },
  );

  it('http 정규화는 상태 코드를 보존한다', () => {
    const result = normalizeApiError(403, undefined);
    expect(result).toEqual({ kind: 'http', status: 403 });
  });

  it('계약 형태가 아닌 본문의 message를 http에 보존한다 — 서버가 준 유일한 단서를 버리지 않는다', () => {
    const result = normalizeApiError(500, { message: '일시적인 오류가 발생했습니다' });

    expect(result).toEqual({
      kind: 'http',
      status: 500,
      message: '일시적인 오류가 발생했습니다',
    });
  });

  it('message가 문자열이 아니면 http에 넣지 않는다 — 화면이 기본 문구를 쓰게 둔다', () => {
    const result = normalizeApiError(500, { message: { detail: '객체' } });

    expect(result.kind).toBe('http');
    if (result.kind === 'http') {
      expect(result.message).toBeUndefined();
    }
  });

  it('조회(GET)의 400도 쓰기와 같은 ErrorResponse 모양이면 validation으로 남는다 — 통보 074·186·201·219', () => {
    const result = normalizeApiError(400, {
      errors: [
        { scope: 'screen', code: 'REQUIRED', field: 'shipDateFrom', message: '기간을 입력하세요' },
      ],
    });

    expect(result.kind).toBe('validation');
  });
});

describe('normalizeApiError — 401', () => {
  it('본문이 ErrorResponse(errors[]) 모양이어도 validation으로 접지 않고 http로 남긴다', () => {
    const result = normalizeApiError(401, {
      errors: [{ scope: 'screen', code: 'UNAUTHENTICATED', message: '로그인이 필요합니다' }],
    });

    expect(result).toEqual({
      kind: 'http',
      status: 401,
      code: 'UNAUTHENTICATED',
      message: '로그인이 필요합니다',
    });
  });

  it('단말 401 의 까닭 코드를 errors[0] 에서 읽는다', () => {
    const result = normalizeApiError(401, {
      errors: [
        {
          scope: 'screen',
          code: 'TERMINAL_EQUIPMENT_STALE',
          message: '없는 설비(#24)로 조회했습니다. POP 을 다시 시작하세요.',
        },
      ],
    });

    expect(result).toEqual({
      kind: 'http',
      status: 401,
      code: 'TERMINAL_EQUIPMENT_STALE',
      message: '없는 설비(#24)로 조회했습니다. POP 을 다시 시작하세요.',
    });
  });

  it('본문이 평문 {code, message} 모양이어도 http로 남긴다', () => {
    const result = normalizeApiError(401, {
      code: 'UNAUTHENTICATED',
      message: '로그인이 필요합니다',
    });

    expect(result).toEqual({
      kind: 'http',
      status: 401,
      code: 'UNAUTHENTICATED',
      message: '로그인이 필요합니다',
    });
  });

  it('메시지를 어디서도 못 찾으면 상태 코드만 남긴다', () => {
    const result = normalizeApiError(401, undefined);

    expect(result).toEqual({ kind: 'http', status: 401 });
  });
});

describe('isUnauthenticated', () => {
  it('401로 정규화된 http 오류를 세션 끊김으로 판정한다', () => {
    expect(isUnauthenticated(normalizeApiError(401, undefined))).toBe(true);
  });

  it('다른 http 상태 코드는 세션 끊김이 아니다', () => {
    expect(isUnauthenticated(normalizeApiError(403, undefined))).toBe(false);
  });

  it('http이 아닌 갈래는 세션 끊김이 아니다', () => {
    expect(isUnauthenticated(NETWORK_ERROR)).toBe(false);
    expect(isUnauthenticated(normalizeApiError(409, { conflictCause: 'user', message: '' }))).toBe(
      false,
    );
  });
});

describe('isTransientStatus — 기다리면 풀리는가', () => {
  it.each([500, 502, 503, 504, 599, 429, 408])('%i 은 기다리면 풀린다', (status) => {
    expect(isTransientStatus(status)).toBe(true);
  });

  it.each([400, 403, 404, 409, 422, 423, 499, 0])('%i 은 기다려도 풀리지 않는다', (status) => {
    expect(isTransientStatus(status)).toBe(false);
  });
});

describe('NETWORK_ERROR', () => {
  it('응답이 없는 실패를 나타내는 network 변형이다 — 상태 코드를 갖지 않는다', () => {
    expect(NETWORK_ERROR).toEqual({ kind: 'network' });
  });
});

describe('isForbidden', () => {
  it('오류 봉투에 담긴 403(validation으로 접힘)도 권한 없음이다', () => {
    const result = normalizeApiError(403, {
      errors: [
        { scope: 'screen', code: 'PERMISSION_DENIED', message: '이 기능을 쓸 권한이 없습니다.' },
      ],
    });

    expect(result.kind).toBe('validation');
    expect(isForbidden(result)).toBe(true);
  });

  it('몸체 없는 403(http)도 권한 없음이다', () => {
    expect(isForbidden(normalizeApiError(403, undefined))).toBe(true);
  });

  it('다른 상태 코드와 연결 끊김은 권한 없음이 아니다', () => {
    expect(isForbidden(normalizeApiError(500, undefined))).toBe(false);
    expect(
      isForbidden(
        normalizeApiError(400, { errors: [{ scope: 'field', code: 'REQUIRED', message: '필수' }] }),
      ),
    ).toBe(false);
    expect(isForbidden(NETWORK_ERROR)).toBe(false);
  });
});
