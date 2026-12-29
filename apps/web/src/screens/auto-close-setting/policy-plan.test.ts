import type { components } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { planPolicyWrite, settingOf } from './policy-plan';

type OperationPolicy = components['schemas']['OperationPolicy'];

const TODAY = '2026-12-29';
const policy = (
  operationPolicyId: number,
  effectiveFrom: string,
  valueNumeric: number,
): OperationPolicy => ({
  operationPolicyId,
  updatedAt: '2026-01-01T09:00:00+07:00',
  policyCode: 'WORK_ORDER_AUTO_FINALIZE_DAYS',
  plantId: 3,
  effectiveFrom,
  valueNumeric,
});
const on = (startDate: string) => ({ enabled: true, startDate });
const off = { enabled: false, startDate: TODAY };

describe('자동 마감 정책 저장 방식', () => {
  it('저장된 행이 없으면 기본값을 보이고 새 행을 만든다', () => {
    expect(settingOf(undefined, true)).toEqual({ enabled: true, startDate: null });
    expect(settingOf(undefined, false)).toEqual({ enabled: false, startDate: null });
    expect(planPolicyWrite([], on('2027-01-04'), TODAY)).toEqual({
      kind: 'create',
      enabled: true,
      effectiveFrom: '2027-01-04',
    });
  });

  it('시작 전인 설정의 날짜를 바꾸면 그 행을 옮긴다', () => {
    const upcoming = policy(1, '2027-01-04', 1);
    expect(planPolicyWrite([upcoming], on('2027-01-11'), TODAY)).toMatchObject({
      kind: 'update',
      policy: upcoming,
      effectiveFrom: '2027-01-11',
    });
  });

  it('오늘 시작한 설정을 뒤로 미루면 오늘 켜진 행이 남지 않는다', () => {
    const today = policy(1, TODAY, 1);
    expect(planPolicyWrite([today], on('2027-01-04'), TODAY)).toMatchObject({
      kind: 'update',
      policy: today,
      effectiveFrom: '2027-01-04',
    });
  });

  it('적용 중인 설정을 끄면 오늘부터 끄는 행을 만든다', () => {
    expect(planPolicyWrite([policy(1, '2026-12-01', 1)], off, TODAY)).toEqual({
      kind: 'create',
      enabled: false,
      effectiveFrom: TODAY,
    });
  });

  it('오늘 끈 뒤 앞날에 켜면 오늘 끈 행은 그대로 둔다', () => {
    expect(planPolicyWrite([policy(1, TODAY, 0)], on('2027-01-04'), TODAY)).toMatchObject({
      kind: 'create',
      effectiveFrom: '2027-01-04',
    });
  });

  it('오늘 행과 앞날 행이 함께 있을 때 끄면 앞날 행을 끈다', () => {
    const upcoming = policy(2, '2027-01-04', 1);
    expect(planPolicyWrite([upcoming, policy(1, TODAY, 0)], off, TODAY)).toMatchObject({
      kind: 'update',
      policy: upcoming,
      enabled: false,
      effectiveFrom: '2027-01-04',
    });
  });
});
