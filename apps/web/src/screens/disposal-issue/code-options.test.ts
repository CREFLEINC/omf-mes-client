import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  canChooseDisposalPartner,
  codeNote,
  codePlaceholder,
  DEFECT_WAREHOUSE_TYPE_CODES,
  DISPOSAL_PARTNER_ROLE_CODE,
  disposalPartnerNote,
  disposalPartnerPlaceholder,
  isDisposalPartnerRolePending,
  isRequiredCodeListPending,
  narrowToDefectWarehouses,
  PLACEHOLDER_DISPOSAL_ISSUE_CODES,
  readDisposalPartnerCondition,
  REQUIRED_CODE_KEYS,
  toCodeOptionSets,
  type CodeValueLists,
  type DisposalPartnerCondition,
} from './code-options';
import type { SelectOption, WarehouseEntry } from './types';

const warehouse = (overrides: Partial<WarehouseEntry> = {}): WarehouseEntry => ({
  value: '9701',
  label: 'SAMPLE-WH-01 · 합성 창고 가',
  isActive: true,
  warehouseTypeCode: 'SAMPLE_WH_TYPE_A',
  ...overrides,
});

describe('자리표시 — 지금의 사실', () => {
  it('닫힌 원천 유형만 고정 계약 값으로 채운다', () => {
    expect(PLACEHOLDER_DISPOSAL_ISSUE_CODES.sourceDocumentType).toEqual(['GOODS_RECEIPT']);
    for (const key of ['issueType', 'reason', 'receiptType', 'status', 'issueStatus'] as const)
      expect(PLACEHOLDER_DISPOSAL_ISSUE_CODES[key]).toEqual([]);
    expect(Object.keys(PLACEHOLDER_DISPOSAL_ISSUE_CODES)).toHaveLength(6);
  });

  it('자리표시 여섯이 그 여섯 그대로다', () => {
    const expected = [
      'issueType',
      'sourceDocumentType',
      'reason',
      'receiptType',
      'status',
      'issueStatus',
    ];

    expect(Object.keys(PLACEHOLDER_DISPOSAL_ISSUE_CODES).sort()).toEqual([...expected].sort());
    expect(Object.keys(toCodeOptionSets(PLACEHOLDER_DISPOSAL_ISSUE_CODES)).sort()).toEqual(
      [...expected].sort(),
    );
  });

  it('출고 상태와 입고 상태의 자리가 갈려 있다', () => {
    expect(Object.keys(PLACEHOLDER_DISPOSAL_ISSUE_CODES)).toContain('issueStatus');
    expect(Object.keys(PLACEHOLDER_DISPOSAL_ISSUE_CODES)).toContain('status');
  });

  it('불량창고 유형의 자리표시도 비어 있다', () => {
    expect(DEFECT_WAREHOUSE_TYPE_CODES).toEqual([]);
  });

  it('등록 필수 코드가 셋이다', () => {
    expect([...REQUIRED_CODE_KEYS]).toEqual(['issueType', 'sourceDocumentType', 'reason']);
  });
});

describe('toCodeOptionSets', () => {
  const filled = (overrides: Partial<CodeValueLists> = {}): CodeValueLists => ({
    ...PLACEHOLDER_DISPOSAL_ISSUE_CODES,
    ...overrides,
  });

  it('값이 없으면 선택지도 없다', () => {
    expect(toCodeOptionSets(PLACEHOLDER_DISPOSAL_ISSUE_CODES).receiptType).toEqual([]);
  });

  it('코드값을 그대로 라벨로 쓰고 차례를 바꾸지 않는다', () => {
    const sets = toCodeOptionSets(filled({ receiptType: ['SAMPLE_TY_B', 'SAMPLE_TY_A'] }));

    expect(sets.receiptType).toEqual([
      { value: 'SAMPLE_TY_B', label: 'SAMPLE_TY_B' },
      { value: 'SAMPLE_TY_A', label: 'SAMPLE_TY_A' },
    ]);
  });

  it('여섯을 모두 옮긴다', () => {
    expect(Object.keys(toCodeOptionSets(PLACEHOLDER_DISPOSAL_ISSUE_CODES))).toHaveLength(6);
  });
});

describe('isRequiredCodeListPending — 두 방향', () => {
  const filledRequired = (): CodeValueLists => ({
    ...PLACEHOLDER_DISPOSAL_ISSUE_CODES,
    issueType: ['SAMPLE_ISSUE_TYPE_A'],
    sourceDocumentType: ['INBOUND_RECEIPT'],
    reason: ['SAMPLE_REASON_A'],
  });

  it('지금은 값이 없어 참이다', () => {
    expect(isRequiredCodeListPending(toCodeOptionSets(PLACEHOLDER_DISPOSAL_ISSUE_CODES))).toBe(
      true,
    );
  });

  it('셋이 모두 차면 거짓이 된다', () => {
    expect(isRequiredCodeListPending(toCodeOptionSets(filledRequired()))).toBe(false);
  });

  it('셋 중 하나만 비어도 참이다', () => {
    for (const key of REQUIRED_CODE_KEYS) {
      const values = { ...filledRequired(), [key]: [] };

      expect(isRequiredCodeListPending(toCodeOptionSets(values))).toBe(true);
    }
  });

  it('조회 조건 코드가 비어도 판정이 바뀌지 않는다', () => {
    const values = { ...filledRequired(), receiptType: [], status: [] };

    expect(isRequiredCodeListPending(toCodeOptionSets(values))).toBe(false);
  });
});

const lookup = (
  overrides: Partial<{
    entries: SelectOption[];
    isError: boolean;
    isLoading: boolean;
    truncated: boolean;
  }> = {},
) => ({
  entries: [{ value: '9561', label: 'SAMPLE-PT-01 · 합성 폐기업체 가' }],
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

const condition = (overrides = {}, isRolePending = false) =>
  readDisposalPartnerCondition(lookup(overrides), isRolePending);

describe('폐기 거래처 선택지 — 두 방향', () => {
  it('비어 있으면 고를 수 없다고 판정한다', () => {
    expect(canChooseDisposalPartner(condition({ entries: [] }, true))).toBe(false);
  });

  it('선택지가 차면 고를 수 있다', () => {
    expect(canChooseDisposalPartner(condition())).toBe(true);
  });

  it('거래처를 코드 자리표시 여섯에 섞지 않는다', () => {
    expect(Object.keys(PLACEHOLDER_DISPOSAL_ISSUE_CODES)).not.toContain('disposalPartner');
    expect(Object.keys(PLACEHOLDER_DISPOSAL_ISSUE_CODES)).toHaveLength(6);
  });
});

describe('폐기 거래처 역할 코드 — 두 방향', () => {
  it('역할 코드가 `DISPOSAL`로 확정돼 있다', () => {
    expect(DISPOSAL_PARTNER_ROLE_CODE).toBe('DISPOSAL');
  });

  it('빈 값은 준비 중이고, 확정된 역할 코드는 준비 중이 아니다', () => {
    expect(isDisposalPartnerRolePending('')).toBe(true);
    expect(isDisposalPartnerRolePending(DISPOSAL_PARTNER_ROLE_CODE)).toBe(false);
  });

  it('역할 코드를 채우면 준비 중이 아니다', () => {
    expect(isDisposalPartnerRolePending('SAMPLE_PARTNER_ROLE_A')).toBe(false);
  });

  it('공백만인 값도 준비 중으로 본다', () => {
    expect(isDisposalPartnerRolePending('   ')).toBe(true);
  });

  it('역할 코드를 코드 자리표시 여섯에 섞지 않는다', () => {
    expect(Object.keys(PLACEHOLDER_DISPOSAL_ISSUE_CODES)).not.toContain('disposalPartnerRole');
  });
});

describe('codeNote · codePlaceholder', () => {
  it('선택지가 비면 왜 비었는지 밝힌다', () => {
    expect(codeNote([])).toBe(messages.pendingCode.note);
    expect(codePlaceholder()).toBe(messages.pendingCode.placeholder);
  });

  it('선택지가 차면 안내를 거둔다', () => {
    expect(codeNote([{ value: 'SAMPLE_TY_A', label: 'SAMPLE_TY_A' }])).toBeUndefined();
  });
});

describe('불량창고 좁힘 — 두 방향', () => {
  const entries = [
    warehouse(),
    warehouse({ value: '9702', warehouseTypeCode: 'SAMPLE_WH_TYPE_B' }),
    warehouse({ value: '9703', warehouseTypeCode: 'SAMPLE_WH_TYPE_C' }),
  ];

  it('자리표시가 비어 있는 지금은 좁히지 못한다', () => {
    expect(narrowToDefectWarehouses(entries, DEFECT_WAREHOUSE_TYPE_CODES)).toEqual(entries);
  });

  it('자리표시를 채우면 그 유형만 남는다', () => {
    expect(
      narrowToDefectWarehouses(entries, ['SAMPLE_WH_TYPE_B']).map((entry) => entry.value),
    ).toEqual(['9702']);
  });

  it('유형이 둘이면 둘 다 남는다', () => {
    expect(
      narrowToDefectWarehouses(entries, ['SAMPLE_WH_TYPE_B', 'SAMPLE_WH_TYPE_C']).map(
        (entry) => entry.value,
      ),
    ).toEqual(['9702', '9703']);
  });

  it('맞는 유형이 하나도 없으면 빈 목록이 된다', () => {
    expect(narrowToDefectWarehouses(entries, ['SAMPLE_WH_TYPE_Z'])).toEqual([]);
  });
});

describe('readDisposalPartnerCondition — 여섯 갈래', () => {
  it('역할 코드가 비면 부르지도 않은 상태다', () => {
    expect(condition({ entries: [] }, true)).toBe('rolePending');
  });

  it('역할 코드가 비면 조회 상태와 무관하게 그 사정이다', () => {
    expect(condition({ entries: [], isError: true }, true)).toBe('rolePending');
    expect(condition({ entries: [], isLoading: true }, true)).toBe('rolePending');
  });

  it('실패 · 미도착 · 0건이 그 차례로 갈린다', () => {
    expect(condition({ entries: [], isError: true, isLoading: true })).toBe('failed');
    expect(condition({ entries: [], isLoading: true })).toBe('loading');
    expect(condition({ entries: [] })).toBe('empty');
  });

  it('잘린 목록과 온전한 목록을 가른다', () => {
    expect(condition({ truncated: true })).toBe('truncated');
    expect(condition()).toBe('ready');
  });
});

describe('사정 → 안내 · 자리표시 · 잠금', () => {
  it('사정마다 안내와 자리표시가 짝으로 갈린다', () => {
    const t = messages.disposalIssue;

    expect([disposalPartnerNote('rolePending'), disposalPartnerPlaceholder('rolePending')]).toEqual(
      [messages.pendingCode.note, messages.pendingCode.placeholder],
    );
    expect([disposalPartnerNote('failed'), disposalPartnerPlaceholder('failed')]).toEqual([
      t.form.partnerFailedNote,
      t.form.partnerFailedPlaceholder,
    ]);
    expect([disposalPartnerNote('empty'), disposalPartnerPlaceholder('empty')]).toEqual([
      undefined,
      t.form.partnerEmptyPlaceholder,
    ]);
    expect([disposalPartnerNote('loading'), disposalPartnerPlaceholder('loading')]).toEqual([
      undefined,
      t.values.referenceLoading,
    ]);
  });

  it('실패·0건의 글자가 「준비 중」과 다르다', () => {
    for (const condition of ['failed', 'empty'] as const) {
      expect(disposalPartnerNote(condition)).not.toBe(messages.pendingCode.note);
      expect(disposalPartnerPlaceholder(condition)).not.toBe(messages.pendingCode.placeholder);
    }
  });

  it('고를 수 있으면 안내도 자리표시도 없다', () => {
    expect(disposalPartnerNote('ready')).toBeUndefined();
    expect(disposalPartnerPlaceholder('ready')).toBeUndefined();
  });

  it('잘려도 고를 수 있고 그 사실만 안내한다', () => {
    expect(canChooseDisposalPartner('truncated')).toBe(true);
    expect(disposalPartnerNote('truncated')).toBe(messages.disposalIssue.form.partnerTruncatedNote);
    expect(disposalPartnerPlaceholder('truncated')).toBeUndefined();
  });

  const ALL_CONDITIONS: Record<DisposalPartnerCondition, true> = {
    rolePending: true,
    failed: true,
    loading: true,
    empty: true,
    truncated: true,
    ready: true,
  };

  it('여섯 갈래가 전수이고 넷은 고를 수 없다', () => {
    const conditions = Object.keys(ALL_CONDITIONS) as DisposalPartnerCondition[];
    const locked = conditions.filter((condition) => !canChooseDisposalPartner(condition));

    expect(conditions).toHaveLength(6);
    expect(locked.sort()).toEqual(['empty', 'failed', 'loading', 'rolePending'].sort());
  });

  it('고를 수 없는 갈래는 안내나 자리표시 중 하나라도 반드시 낸다', () => {
    for (const condition of Object.keys(ALL_CONDITIONS) as DisposalPartnerCondition[]) {
      if (canChooseDisposalPartner(condition)) continue;

      expect(disposalPartnerNote(condition) ?? disposalPartnerPlaceholder(condition)).toBeDefined();
    }
  });

  it('안내가 다시 시도를 가리키지 않고 낱말이 「선택지」로 통일된다', () => {
    for (const condition of Object.keys(ALL_CONDITIONS) as DisposalPartnerCondition[]) {
      const note = disposalPartnerNote(condition);

      if (note === undefined) continue;

      expect(note).not.toContain('다시 시도');
      expect(note).not.toContain('이름 목록');
    }

    expect(disposalPartnerNote('failed')).not.toBe(messages.disposalIssue.filters.lookupFailed);
    expect(disposalPartnerNote('truncated')).not.toBe(
      messages.disposalIssue.filters.lookupTruncated,
    );
  });
});
