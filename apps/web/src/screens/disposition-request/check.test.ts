import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { hasNormalDecision, toCheck, toDecisionTotals, type CheckInput } from './check';
import { dispositionTypeLabel } from './codes';
import { decisionFixture, productCandidate, returnCandidate } from './fixtures';
import { formatQty, toCandidateRow, toDecisionRow } from './types';

const t = messages.dispositionRequest.check;
const networkError: ApiError = { kind: 'network' };

/** 부적합 없는 대상에 다 적은 상태 — 시험마다 한 칸씩 바꾼다. */
const input = (overrides: Partial<CheckInput> = {}): CheckInput => ({
  row: toCandidateRow(returnCandidate()),
  detail: { isPending: false, isError: false },
  severityReady: true,
  severityName: '중',
  hasDescription: true,
  isDescriptionShort: false,
  isQtyEmpty: false,
  qtyError: undefined,
  qtyText: '200',
  uomLabel: 'EA',
  decisionTotals: [],
  isSaving: false,
  writeError: null,
  ...overrides,
});

describe('toCheck — 부적합 없음', () => {
  it('다 적으면 파랑으로 의뢰 수량 · 심각도를 말하고 연다', () => {
    expect(toCheck(input())).toEqual({
      tone: 'ready',
      text: t.ready('200', 'EA'),
      items: [t.severity('중'), t.handoff],
      canSubmit: true,
      isUncertain: false,
    });
  });

  it('심각도 → 내용 → 의뢰 수량 순으로 먼저 걸리는 것 하나만 말한다', () => {
    expect(toCheck(input({ severityName: null, hasDescription: false })).text).toBe(t.noSeverity);
    expect(toCheck(input({ hasDescription: false, isQtyEmpty: true })).text).toBe(t.noDescription);
    expect(toCheck(input({ isQtyEmpty: true })).text).toBe(t.noQty);
    expect(toCheck(input({ isQtyEmpty: true })).canSubmit).toBe(false);
  });

  /* G-2 — 선택지가 비면 지어내지 않고 까닭을 들어 막는다. */
  it('심각도 선택지가 비면 빨강으로 막는다', () => {
    const check = toCheck(input({ severityReady: false, severityName: null }));

    expect(check.tone).toBe('error');
    expect(check.text).toBe(t.severityPending);
  });

  it('틀린 의뢰 수량은 빨강으로 까닭을 덧붙인다', () => {
    const check = toCheck(input({ qtyError: '대상 수량 200을(를) 넘을 수 없습니다' }));

    expect(check.tone).toBe('error');
    expect(check.text).toBe(t.qtyError);
    expect(check.items).toEqual(['대상 수량 200을(를) 넘을 수 없습니다']);
    expect(check.canSubmit).toBe(false);
  });

  /* A-12 — 짧은 내용은 막지 않고 알린다. */
  it('내용이 짧으면 노랑으로 알리되 연다', () => {
    const check = toCheck(input({ isDescriptionShort: true }));

    expect(check.tone).toBe('warning');
    expect(check.items).toContain(t.shortDescription);
    expect(check.canSubmit).toBe(true);
  });
});

describe('toCheck — 부적합이 있는 대상', () => {
  const row = toCandidateRow(productCandidate());

  it('의뢰 전이면 심각도 · 내용을 묻지 않고 수량만 본다', () => {
    const check = toCheck(input({ row, severityName: null, hasDescription: false }));

    expect(check.tone).toBe('ready');
    expect(check.items).toEqual([t.handoff]);
    expect(check.canSubmit).toBe(true);
  });

  /* 잠금 토큰은 상세가 내린다 — 상세가 오기 전에는 의뢰할 수 없다. */
  it('상세를 불러오는 중이거나 못 읽으면 막는다', () => {
    expect(toCheck(input({ row, detail: { isPending: true, isError: false } })).text).toBe(
      t.detailLoading,
    );
    const failed = toCheck(input({ row, detail: { isPending: false, isError: true } }));
    expect(failed.tone).toBe('error');
    expect(failed.text).toBe(t.detailFailed);
  });

  it('판정 대기는 어디서 판정하는지를 말하고 닫는다', () => {
    const pending = toCandidateRow(
      productCandidate({ nonconformanceStatusCode: 'PENDING_DECISION' }),
    );

    expect(toCheck(input({ row: pending }))).toEqual({
      tone: 'pending',
      text: t.pending,
      items: [t.pendingWhere],
      canSubmit: false,
      isUncertain: false,
    });
  });

  it('판정 완료는 처분별 합을 말한다', () => {
    const decided = toCandidateRow(productCandidate({ nonconformanceStatusCode: 'DECIDED' }));
    const check = toCheck(input({ row: decided, decisionTotals: ['재작업 240 EA', '폐기 60 EA'] }));

    expect(check.tone).toBe('done');
    expect(check.items).toEqual(['재작업 240 EA', '폐기 60 EA']);
    expect(check.canSubmit).toBe(false);
  });

  /* ⛔ 모르는 상태 코드에 이름을 지어내지 않는다(G-9) — 코드를 들어 막는다. */
  it('모르는 상태 코드는 코드를 들어 막는다', () => {
    const unknown = toCandidateRow(productCandidate({ nonconformanceStatusCode: 'ON_HOLD' }));
    const check = toCheck(input({ row: unknown }));

    expect(check.tone).toBe('error');
    expect(check.text).toBe(t.unknownStage('ON_HOLD'));
  });
});

describe('toCheck — 저장 중 · 결과를 모르는 저장', () => {
  it('보내는 중에는 닫는다', () => {
    const check = toCheck(input({ isSaving: true }));

    expect(check.text).toBe(t.saving);
    expect(check.canSubmit).toBe(false);
  });

  /* ⭐ 통신이 끊긴 쓰기는 적용됐는지 모른다 — 잠그되 [결과 확인]으로 나갈 길을 낸다. */
  it('결과를 모르는 저장은 다른 무엇보다 먼저 말하고 나갈 길을 낸다', () => {
    const check = toCheck(input({ writeError: networkError, severityName: null }));

    expect(check).toMatchObject({
      tone: 'error',
      text: t.uncertain,
      canSubmit: false,
      isUncertain: true,
    });
  });

  it('서버가 실행 전에 거절한 것(409)은 결과를 모르는 저장이 아니다', () => {
    const conflict: ApiError = { kind: 'conflict', message: '', status: 409 } as ApiError;

    expect(toCheck(input({ writeError: conflict })).isUncertain).toBe(false);
  });
});

describe('toDecisionTotals · hasNormalDecision', () => {
  const totals = (decisions: Parameters<typeof decisionFixture>[0][]): string[] =>
    toDecisionTotals(
      decisions.map((each) => toDecisionRow(decisionFixture(each))),
      dispositionTypeLabel,
      () => 'EA',
      formatQty,
    );

  it('같은 처분은 수량을 더해 한 마디로 적는다', () => {
    expect(
      totals([
        { dispositionTypeCode: 'REWORK', decisionQty: 1200 },
        { dispositionDecisionId: 2, dispositionTypeCode: 'REWORK', decisionQty: 720 },
        { dispositionDecisionId: 3, dispositionTypeCode: 'SCRAP', decisionQty: 480 },
      ]),
    ).toEqual(['재작업 1,920 EA', '폐기 480 EA']);
  });

  it('정상 처분이 있을 때만 재고 재등록 길이 열린다', () => {
    const rework = [toDecisionRow(decisionFixture())];
    const normal = [toDecisionRow(decisionFixture({ dispositionTypeCode: 'NORMAL' }))];

    expect(hasNormalDecision(rework)).toBe(false);
    expect(hasNormalDecision(normal)).toBe(true);
  });
});
