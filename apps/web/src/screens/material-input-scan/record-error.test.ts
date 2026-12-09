import { normalizeApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { describeRecordError } from './record-error';

describe('describeRecordError', () => {
  it('몸체 없는 403 은 권한 문구를 낸다', () => {
    expect(describeRecordError(new ApiRequestError({ kind: 'http', status: 403 }))).toBe(
      messages.httpError.forbidden,
    );
  });

  /* omf-all-around#242 — 실제 서버는 403 을 오류 봉투에 담아 보내 정규화가 validation 으로 접는다. */
  it('오류 봉투에 담긴 403 은 권한 문구 뒤에 서버 사유를 잇는다', () => {
    const error = new ApiRequestError(
      normalizeApiError(403, {
        errors: [
          { scope: 'screen', code: 'PERMISSION_DENIED', message: '이 기능을 쓸 권한이 없습니다.' },
        ],
      }),
      { httpStatus: 403 },
    );

    expect(describeRecordError(error)).toBe(
      `${messages.httpError.forbidden} 이 기능을 쓸 권한이 없습니다.`,
    );
  });

  it('403 이 아닌 검증 거부는 서버 문구를 그대로 낸다', () => {
    const error = new ApiRequestError(
      normalizeApiError(422, {
        errors: [{ scope: 'screen', code: 'BOM_MISMATCH', message: 'BOM 에 없는 자재입니다.' }],
      }),
    );

    expect(describeRecordError(error)).toBe('BOM 에 없는 자재입니다.');
  });

  it('US2-5 반제품 남은 수량 초과(409)는 남은·실적·이미 투입을 시안 문구로 말한다', () => {
    const error = new ApiRequestError(
      normalizeApiError(409, {
        errors: [
          {
            scope: 'field',
            field: 'inputQty',
            code: 'WIP_QTY_EXCEEDED',
            message: '남은 수량을 넘습니다 (남은 40)',
          },
        ],
        meta: { remainingQty: 40, producedQty: 100 },
      }),
    );

    expect(describeRecordError(error, 'EA')).toBe(
      '남은 수량(40 EA)보다 많이 넣었습니다. 실적 100 중 60 은 이미 투입했습니다.',
    );
    expect(describeRecordError(error)).toBe(
      '남은 수량(40)보다 많이 넣었습니다. 실적 100 중 60 은 이미 투입했습니다.',
    );
  });

  /* 피처 018 FR-001·002 — 409 meta 에 옛 자동 연결·조정이 오면 이미 투입 = 실적 − 남은 − 연결 + 조정. */
  it('FR-002 반제품 남은 수량 초과(409) meta 의 옛 자동 연결·조정을 빼고 이미 투입을 말한다', () => {
    const error = new ApiRequestError(
      normalizeApiError(409, {
        errors: [
          {
            scope: 'field',
            field: 'inputQty',
            code: 'WIP_QTY_EXCEEDED',
            message: '남은 수량을 넘습니다 (남은 12)',
          },
        ],
        meta: { remainingQty: 12, producedQty: 60, chainedQty: 48, adjustedQty: 0 },
      }),
    );

    expect(describeRecordError(error, 'EA')).toBe(
      '남은 수량(12 EA)보다 많이 넣었습니다. 실적 60 중 0 은 이미 투입했습니다.',
    );

    const adjusted = new ApiRequestError(
      normalizeApiError(409, {
        errors: [{ scope: 'field', field: 'inputQty', code: 'WIP_QTY_EXCEEDED', message: 'x' }],
        meta: { remainingQty: 20, producedQty: 100, chainedQty: 0, adjustedQty: -20 },
      }),
    );
    expect(describeRecordError(adjusted)).toBe(
      '남은 수량(20)보다 많이 넣었습니다. 실적 100 중 60 은 이미 투입했습니다.',
    );
  });

  /* 피처 018 FR-015·K-2 — 끔 공정의 자재 LOT·배포 전 W/O 반제품 거절은 서버 문구 그대로(오프라인 대기분 거절도 같다). */
  it('US4-1 「자재 투입 스캔」 끔 공정 거절(400 STATE_LOCKED)은 서버 문구를 그대로 낸다', () => {
    for (const message of [
      '이 공정은 자재 투입 스캔을 쓰지 않습니다 — 출고된 자재로 매칭합니다',
      '배포 전 작업지시라 반제품은 자재 정산 때 앞 공정에서 자동으로 잇습니다',
    ]) {
      const error = new ApiRequestError(
        normalizeApiError(400, {
          errors: [{ scope: 'field', field: 'workOrderId', code: 'STATE_LOCKED', message }],
        }),
      );
      expect(describeRecordError(error, 'EA')).toBe(message);
    }
  });

  /* 피처 017 FR-012 — 최종 마감된 W/O 투입은 서버 400 STATE_LOCKED 문구를 그대로(오프라인 대기분 거절 목록도 같은 문구). */
  it('US3-1 최종 마감된 작업지시 투입 거절(400 STATE_LOCKED)은 서버 문구를 그대로 낸다', () => {
    const error = new ApiRequestError(
      normalizeApiError(400, {
        errors: [
          {
            scope: 'field',
            field: 'workOrderId',
            code: 'STATE_LOCKED',
            message: '자재 정산을 마친 작업지시라 투입할 수 없습니다',
          },
        ],
      }),
    );

    expect(describeRecordError(error, 'EA')).toBe('자재 정산을 마친 작업지시라 투입할 수 없습니다');
  });

  it('US6-4 투입 스캔 미사용 공정 투입 거절(400 STATE_LOCKED)도 서버 문구를 그대로 낸다', () => {
    const error = new ApiRequestError(
      normalizeApiError(400, {
        errors: [
          {
            scope: 'field',
            field: 'workOrderId',
            code: 'STATE_LOCKED',
            message: '이 공정은 투입 스캔을 쓰지 않습니다 — 출고된 자재로 매칭합니다',
          },
        ],
      }),
    );

    expect(describeRecordError(error)).toBe(
      '이 공정은 투입 스캔을 쓰지 않습니다 — 출고된 자재로 매칭합니다',
    );
  });

  it('US2-3 반제품 400(다른 품목·앞 공정 아님)은 서버 문구를 그대로 낸다', () => {
    const error = new ApiRequestError(
      normalizeApiError(400, {
        errors: [
          { scope: 'field', field: 'lotId', code: 'INVALID', message: '다른 품목의 반제품입니다' },
        ],
      }),
    );

    expect(describeRecordError(error, 'EA')).toBe('다른 품목의 반제품입니다');
  });
});

describe('describeRecordError — 피처 020 출고 안 된 LOT', () => {
  const NOT_ISSUED = '투입할 수 없는 자재입니다 — 이 작업지시로 출고된 자재 LOT 이 아닙니다.';

  it('US6-1 FR-021 출고 안 된 LOT 거절(400 lotId)은 서버 문구를 그대로 낸다', () => {
    const error = new ApiRequestError(
      normalizeApiError(400, {
        errors: [{ scope: 'field', field: 'lotId', code: 'INVALID', message: NOT_ISSUED }],
      }),
    );

    expect(describeRecordError(error)).toBe(NOT_ISSUED);
  });

  it('US6-3 오프라인 큐가 뒤에 받은 같은 거절도 같은 문구 — 상태 코드가 실려 와도 갈래가 같다', () => {
    const error = new ApiRequestError(
      normalizeApiError(400, {
        errors: [{ scope: 'field', field: 'lotId', code: 'INVALID', message: NOT_ISSUED }],
      }),
      { httpStatus: 400 },
    );

    expect(describeRecordError(error, 'EA')).toBe(NOT_ISSUED);
  });
});
