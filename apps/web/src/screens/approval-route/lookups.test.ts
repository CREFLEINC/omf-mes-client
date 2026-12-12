import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  describeApprover,
  describeBusinessUnit,
  describeReference,
  lookupNote,
  toBusinessUnit,
  toBusinessUnitOptions,
  toReference,
} from './lookups';
import type { LookupResult, ReferenceSource } from './lookups';
import type { ApproverDisplay, LookupEntry } from './types';

const t = messages.approvalRoute;

const entries: LookupEntry[] = [
  { value: '9101', label: '합성사업부1', isActive: true },
  { value: '9102', label: '합성사업부2', isActive: false },
];

const source = (patch: Partial<ReferenceSource> = {}): ReferenceSource => ({
  entries,
  isError: false,
  isLoading: false,
  truncated: false,
  ...patch,
});

const lookup = (patch: Partial<LookupResult> = {}): LookupResult => ({
  entries,
  isError: false,
  isLoading: false,
  truncated: false,
  refetch: () => undefined,
  ...patch,
});

const step = (patch: Partial<ApproverDisplay> = {}): ApproverDisplay => ({
  approverName: '합성 승인자1',
  approverDepartmentName: '합성부서',
  ...patch,
});

describe('toReference', () => {
  it('목록에 있으면 이름을 낸다', () => {
    expect(toReference(source(), 9101)).toEqual({ kind: 'named', label: '합성사업부1' });
  });

  it('목록에 없으면 알 수 없음이다', () => {
    expect(toReference(source(), 9999)).toEqual({ kind: 'unknown' });
  });

  it('아직 오지 않았으면 「목록에 없음」이 아니다', () => {
    expect(toReference(source({ entries: [], isLoading: true }), 9101)).toEqual({
      kind: 'loading',
    });
  });

  it('실패는 미도착보다 앞선다', () => {
    expect(toReference(source({ entries: [], isError: true, isLoading: true }), 9101)).toEqual({
      kind: 'failed',
    });
  });

  it('네 갈래의 문구가 서로 다르다', () => {
    const labels = [
      describeReference({ kind: 'named', label: '합성사업부1' }),
      describeReference({ kind: 'unknown' }),
      describeReference({ kind: 'loading' }),
      describeReference({ kind: 'failed' }),
    ];

    expect(new Set(labels).size).toBe(4);
    expect(labels[1]).toBe(t.values.unknown);
    expect(labels[2]).toBe(t.values.referenceLoading);
    expect(labels[3]).toBe(t.values.referenceFailed);
  });
});

describe('toBusinessUnit', () => {
  it('사업부를 비운 결재선은 「전 사업부 공통」이다', () => {
    expect(toBusinessUnit(source(), null)).toEqual({ kind: 'allUnits' });
    expect(describeBusinessUnit({ kind: 'allUnits' })).toBe(t.values.allBusinessUnits);
  });

  it('참조 조회가 실패하거나 아직 오지 않아도 「전 사업부 공통」은 흔들리지 않는다', () => {
    expect(toBusinessUnit(source({ entries: [], isError: true }), null)).toEqual({
      kind: 'allUnits',
    });
    expect(toBusinessUnit(source({ entries: [], isLoading: true }), null)).toEqual({
      kind: 'allUnits',
    });
  });

  it('사업부가 지정되면 네 갈래를 그대로 쓴다', () => {
    expect(toBusinessUnit(source(), 9101)).toEqual({ kind: 'named', label: '합성사업부1' });
    expect(toBusinessUnit(source(), 9999)).toEqual({ kind: 'unknown' });
    expect(toBusinessUnit(source({ entries: [], isLoading: true }), 9101)).toEqual({
      kind: 'loading',
    });
    expect(toBusinessUnit(source({ entries: [], isError: true }), 9101)).toEqual({
      kind: 'failed',
    });
  });

  it('어느 갈래에도 내부 번호가 없다', () => {
    const labels = [null, 9101, 9999].map((id) =>
      describeBusinessUnit(toBusinessUnit(source(), id)),
    );

    expect(labels).toContain('합성사업부1');
    for (const label of labels) expect(label).not.toContain('9101');
  });
});

describe('lookupNote', () => {
  it('정상이면 안내가 없다', () => {
    expect(lookupNote(lookup())).toBeUndefined();
  });

  it('잘리면 그 사실을 밝힌다', () => {
    expect(lookupNote(lookup({ truncated: true }))).toBe(t.filters.lookupTruncated);
  });

  it('실패가 잘림보다 앞선다', () => {
    expect(lookupNote(lookup({ truncated: true, isError: true }))).toBe(t.filters.lookupFailed);
  });
});

describe('toBusinessUnitOptions', () => {
  it('미사용 값을 빼지 않고 표식만 붙인다', () => {
    expect(toBusinessUnitOptions(entries)).toEqual([
      { value: '9101', label: '합성사업부1' },
      { value: '9102', label: `합성사업부2${t.values.inactiveSuffix}` },
    ]);
  });
});

describe('describeApprover', () => {
  it('이름과 부서를 함께 낸다', () => {
    expect(describeApprover(step())).toBe('합성 승인자1 · 합성부서');
  });

  it('부서가 없으면 이름만 낸다', () => {
    expect(describeApprover(step({ approverDepartmentName: null }))).toBe('합성 승인자1');
  });

  it('이름이 없으면 번호가 아니라 「확인할 수 없습니다」를 낸다', () => {
    expect(describeApprover(step())).toContain('합성 승인자1');
    expect(describeApprover(step({ approverName: null }))).toBe(t.values.approverUnknown);
  });

  it('이름이 없으면 부서만으로 이름을 만들지 않는다', () => {
    expect(describeApprover(step({ approverName: null, approverDepartmentName: '합성부서' }))).toBe(
      t.values.approverUnknown,
    );
  });
});
