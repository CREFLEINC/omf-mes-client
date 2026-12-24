import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import type { PostApproval, Submission } from './approval-progress';
import {
  toCodeOptionSets,
  type CodeValueLists,
  type DisposalPartnerCondition,
} from './code-options';
import type { DisposalReadyState } from './disposal-selection';
import type { DisposalDraft } from './types';
import { EMPTY_DISPOSAL_DRAFT } from './types';
import {
  CODE_FIELD_NAMES,
  CODE_MAX,
  disposalBlockReason,
  DISPOSAL_FORM_FIELDS,
  postBlockReason,
  POST_FORM_FIELDS,
  type PostGateInput,
  resubmitBlockReason,
  SUBMIT_FORM_FIELDS,
  validateDisposalDraft,
} from './validation';

const t = messages.disposalIssue;

const READY: DisposalReadyState = { kind: 'ready' };
const BLOCKED: DisposalReadyState = { kind: 'blocked', reason: '고른 줄이 없습니다' };

const FILLED_DRAFT: DisposalDraft = {
  codes: {
    issueType: 'SAMPLE_GI_TYPE_A',
    sourceDocumentType: 'INBOUND_RECEIPT',
    reason: 'SAMPLE_GI_REASON_A',
  },
  issuedDate: '2026-08-11',
  issuedTime: '09:30',
  remarks: '',
  isSelfDisposal: true,
  disposalPartnerId: '',
  reason: '합성 폐기 사유',
};

const PARTNER_DRAFT: DisposalDraft = {
  ...FILLED_DRAFT,
  isSelfDisposal: false,
  disposalPartnerId: '9251',
};

const UNDECIDED_DRAFT: DisposalDraft = {
  ...FILLED_DRAFT,
  isSelfDisposal: false,
  disposalPartnerId: '',
};

const ROLE_PENDING: DisposalPartnerCondition = 'rolePending';

const READY_PARTNERS: DisposalPartnerCondition = 'ready';

const FILLED_LISTS: CodeValueLists = {
  issueType: ['SAMPLE_GI_TYPE_A'],
  sourceDocumentType: ['INBOUND_RECEIPT'],
  reason: ['SAMPLE_GI_REASON_A'],
  receiptType: [],
  status: [],
  issueStatus: [],
};

const EMPTY_LISTS: CodeValueLists = {
  issueType: [],
  sourceDocumentType: [],
  reason: [],
  receiptType: [],
  status: [],
  issueStatus: [],
};

const block = (
  draft: DisposalDraft = FILLED_DRAFT,
  lists: CodeValueLists = FILLED_LISTS,
  selection: DisposalReadyState = READY,
  disposalPartner: DisposalPartnerCondition = ROLE_PENDING,
): string | null =>
  disposalBlockReason({
    codeOptions: toCodeOptionSets(lists),
    draft,
    selection,
    disposalPartner,
  });

describe('disposalBlockReason', () => {
  it.each([
    [{ isPending: true, isError: false }, t.actionReasons.requestedLotsPending],
    [{ isPending: false, isError: true }, t.actionReasons.requestedLotsFailed],
  ])('이미 요청한 품목인지 확인되기 전에는 잠긴다 (%o)', (requestedLots, expected) => {
    expect(
      disposalBlockReason({
        codeOptions: toCodeOptionSets(FILLED_LISTS),
        draft: FILLED_DRAFT,
        selection: READY,
        disposalPartner: ROLE_PENDING,
        requestedLots,
      }),
    ).toBe(expected);
  });

  it('필수 코드 값 목록이 비어 있으면 잠긴다', () => {
    expect(block(FILLED_DRAFT, EMPTY_LISTS)).toBe(t.actionReasons.codeListPending);
  });

  it('값 목록이 채워지고 다 고르면 열린다', () => {
    expect(block()).toBeNull();
  });

  it.each(['issueType', 'sourceDocumentType', 'reason'] as const)(
    '값 목록 셋 중 %s 하나만 비어도 잠긴다',
    (key) => {
      expect(block(FILLED_DRAFT, { ...FILLED_LISTS, [key]: [] })).toBe(
        t.actionReasons.codeListPending,
      );
    },
  );

  it('줄 판정의 사유를 그대로 낸다', () => {
    expect(block(FILLED_DRAFT, FILLED_LISTS, BLOCKED)).toBe(BLOCKED.reason);
  });

  it.each(['issueType', 'sourceDocumentType', 'reason'] as const)(
    '코드 %s를 고르지 않으면 잠긴다',
    (key) => {
      const draft = { ...FILLED_DRAFT, codes: { ...FILLED_DRAFT.codes, [key]: '  ' } };

      expect(block(draft)).toBe(t.actionReasons.needsCodes);
    },
  );

  it('출고 일자·시각이 비면 각각의 사유가 나온다', () => {
    expect(block({ ...FILLED_DRAFT, issuedDate: '' })).toBe(t.actionReasons.needsIssuedDate);
    expect(block({ ...FILLED_DRAFT, issuedTime: '' })).toBe(t.actionReasons.needsIssuedTime);
  });

  it.each(['', '   ', '\n'])('상신 사유가 %j이면 잠긴다', (reason) => {
    expect(block({ ...FILLED_DRAFT, reason })).toBe(t.actionReasons.needsReason);
  });

  it('사유 코드를 골랐어도 상신 사유가 비면 잠긴다', () => {
    expect(block({ ...FILLED_DRAFT, reason: '' })).toBe(t.actionReasons.needsReason);
  });
});

describe('disposalBlockReason — 도착지 세 갈래', () => {
  it('선택칸이 잠겨 있으면 자체 폐기를 가리키는 사유가 나온다', () => {
    expect(block(UNDECIDED_DRAFT)).toBe(t.actionReasons.disposalPartnerPending);
  });

  it.each(['failed', 'loading', 'empty'] as const)(
    '%s이면 지금 고를 수 없다고 말한다 — 「준비 중」이라 하지 않는다',
    (condition) => {
      expect(block(UNDECIDED_DRAFT, FILLED_LISTS, READY, condition)).toBe(
        t.actionReasons.disposalPartnerUnavailable,
      );
      expect(block(UNDECIDED_DRAFT, FILLED_LISTS, READY, condition)).not.toBe(
        t.actionReasons.disposalPartnerPending,
      );
    },
  );

  it('잘린 목록이면 고르라고 말한다', () => {
    expect(block(UNDECIDED_DRAFT, FILLED_LISTS, READY, 'truncated')).toBe(
      t.actionReasons.needsDisposalDestination,
    );
  });

  it.each(['rolePending', 'failed', 'loading', 'empty'] as const)(
    '%s이어도 자체 폐기로는 열린다',
    (condition) => {
      expect(block(FILLED_DRAFT, FILLED_LISTS, READY, condition)).toBeNull();
    },
  );

  it('선택칸이 열려 있으면 고르라고 말한다', () => {
    expect(block(UNDECIDED_DRAFT, FILLED_LISTS, READY, READY_PARTNERS)).toBe(
      t.actionReasons.needsDisposalDestination,
    );
  });

  it('자체 폐기를 체크하면 선택지가 없어도 열린다', () => {
    expect(block(FILLED_DRAFT)).toBeNull();
  });

  it('거래처를 고르면 열린다', () => {
    expect(block(PARTNER_DRAFT, FILLED_LISTS, READY, READY_PARTNERS)).toBeNull();
  });

  it.each(['9251x', '0', '   '])('번호로 읽을 수 없는 거래처 값 %j이면 여전히 잠긴다', (value) => {
    expect(
      block({ ...PARTNER_DRAFT, disposalPartnerId: value }, FILLED_LISTS, READY, READY_PARTNERS),
    ).toBe(t.actionReasons.needsDisposalDestination);
  });

  it('코드·일시가 도착지보다 앞이다', () => {
    expect(block({ ...UNDECIDED_DRAFT, codes: { ...FILLED_DRAFT.codes, reason: '' } })).toBe(
      t.actionReasons.needsCodes,
    );
    expect(block({ ...UNDECIDED_DRAFT, issuedDate: '' })).toBe(t.actionReasons.needsIssuedDate);
    expect(block({ ...UNDECIDED_DRAFT, issuedTime: '' })).toBe(t.actionReasons.needsIssuedTime);
  });

  it('도착지가 요청 사유보다 앞이다', () => {
    expect(block({ ...UNDECIDED_DRAFT, reason: '' })).toBe(t.actionReasons.disposalPartnerPending);
  });
});

describe('resubmitBlockReason', () => {
  it('이미 상신된 품의는 잠긴다', () => {
    expect(
      resubmitBlockReason({ isRejected: false, submission: 'submitted', reason: '사유' }),
    ).toBe(t.actionReasons.alreadySubmitted);
  });

  it('반려된 품의는 사유를 적으면 다시 요청할 수 있다', () => {
    expect(
      resubmitBlockReason({ isRejected: true, submission: 'submitted', reason: '사유' }),
    ).toBeNull();
    expect(resubmitBlockReason({ isRejected: true, submission: 'submitted', reason: '' })).toBe(
      t.actionReasons.needsReason,
    );
  });

  it('상신 여부를 확인할 수 없으면 잠긴다', () => {
    expect(resubmitBlockReason({ isRejected: false, submission: 'unusable', reason: '사유' })).toBe(
      t.actionReasons.submissionUnknown,
    );
  });

  it.each(['', '   '])('사유가 %j이면 잠긴다', (reason) => {
    expect(resubmitBlockReason({ isRejected: false, submission: 'notSubmitted', reason })).toBe(
      t.actionReasons.needsReason,
    );
  });

  it('미상신 전표에 사유를 적으면 열린다', () => {
    expect(
      resubmitBlockReason({ isRejected: false, submission: 'notSubmitted', reason: '사유' }),
    ).toBeNull();
  });

  it('이미 상신됐으면 사유가 비어도 그 사유를 먼저 낸다', () => {
    expect(resubmitBlockReason({ isRejected: false, submission: 'submitted', reason: '' })).toBe(
      t.actionReasons.alreadySubmitted,
    );
  });
});

describe('validateDisposalDraft', () => {
  it('상한을 넘는 코드에 계약 필드 이름으로 오류를 매긴다', () => {
    const long = 'x'.repeat(CODE_MAX + 1);
    const draft = { ...FILLED_DRAFT, codes: { ...FILLED_DRAFT.codes, issueType: long } };

    expect(validateDisposalDraft(draft)).toEqual({
      [CODE_FIELD_NAMES.issueType]: t.errors.codeTooLong(CODE_MAX),
    });
  });

  it('앞뒤 공백을 뺀 길이로 잰다', () => {
    const draft = {
      ...FILLED_DRAFT,
      codes: { ...FILLED_DRAFT.codes, issueType: `  ${'x'.repeat(CODE_MAX)}  ` },
    };

    expect(validateDisposalDraft(draft)).toEqual({});
  });

  it('상신 사유가 공백만이면 사유 칸에 오류를 매긴다', () => {
    expect(validateDisposalDraft({ ...FILLED_DRAFT, reason: '   ' })).toEqual({
      reason: t.errors.reasonRequired,
    });
  });

  it('채워진 초안에는 오류가 없다', () => {
    expect(validateDisposalDraft(FILLED_DRAFT)).toEqual({});
  });

  it('빈 초안은 사유 오류만 낸다 — 나머지는 잠금 사유가 맡는다', () => {
    expect(validateDisposalDraft(EMPTY_DISPOSAL_DRAFT)).toEqual({
      reason: t.errors.reasonRequired,
    });
  });
});

describe('화면이 아는 필드', () => {
  it('폼에 칸이 있는 이름만 담는다', () => {
    expect([...DISPOSAL_FORM_FIELDS].sort()).toEqual(
      [
        'issueTypeCode',
        'sourceDocumentTypeCode',
        'reasonCode',
        'issuedAt',
        'remarks',
        'destinationId',
      ].sort(),
    );
  });

  it('destinationId는 담는다 — 그 오류를 보일 칸이 생겼다', () => {
    expect(DISPOSAL_FORM_FIELDS).toContain('destinationId');
  });

  it('destinationTypeCode는 담지 않는다 — 화면이 고르는 값이 아니다', () => {
    expect(DISPOSAL_FORM_FIELDS).not.toContain('destinationTypeCode');
    expect(Object.values(CODE_FIELD_NAMES)).not.toContain('destinationTypeCode');
    expect(Object.values(CODE_FIELD_NAMES)).not.toContain('destinationId');
  });

  it.each([
    'sourceDocumentId',
    'sourceWarehouseId',
    'businessDate',
    'occurredAt',
    'lines',
    'postImmediately',
  ])('%s는 담지 않는다', (field) => {
    expect(DISPOSAL_FORM_FIELDS).not.toContain(field);
  });

  it('상신이 아는 필드는 사유 하나다', () => {
    expect(SUBMIT_FORM_FIELDS).toEqual(['reason']);
  });

  it('전기가 아는 필드는 없다', () => {
    expect(POST_FORM_FIELDS).toEqual([]);
  });
});

describe('postBlockReason — 처리를 잠글 근거', () => {
  it('취소된 전표는 승인됐어도 잠근다', () => {
    expect(
      postBlockReason({
        isCancelled: true,
        isCancelRequested: false,
        isPosted: false,
        submission: 'submitted',
        approval: { kind: 'approved' },
      }),
    ).toBe(t.actionReasons.postCancelled);
  });

  it('취소를 요청한 전표는 승인됐어도 잠근다', () => {
    expect(
      postBlockReason({
        isCancelled: false,
        isCancelRequested: true,
        isPosted: false,
        submission: 'submitted',
        approval: { kind: 'approved' },
      }),
    ).toBe(t.actionReasons.postCancelRequested);
  });

  it('결재를 요청한 전표는 이미 처리했으면 잠근다', () => {
    for (const submission of ['submitted', 'unusable'] as const) {
      expect(
        postBlockReason({
          isCancelled: false,
          isCancelRequested: false,
          isPosted: true,
          submission,
          approval: { kind: 'approved' },
        }),
      ).toBe(t.actionReasons.alreadyPosted);
    }
  });

  it('미상신이면 잠그고 그 사유를 낸다', () => {
    expect(
      postBlockReason({
        isCancelled: false,
        isCancelRequested: false,
        isPosted: false,
        submission: 'notSubmitted',
        approval: { kind: 'judgePending' },
      }),
    ).toBe(t.actionReasons.postNeedsSubmission);
  });

  it('상신됐고 자리표시가 비면 잠그지 않는다', () => {
    expect(
      postBlockReason({
        isCancelled: false,
        isCancelRequested: false,
        isPosted: false,
        submission: 'submitted',
        approval: { kind: 'judgePending' },
      }),
    ).toBe(null);
  });

  it('자리표시가 채워지고 승인 전이면 잠근다', () => {
    expect(
      postBlockReason({
        isCancelled: false,
        isCancelRequested: false,
        isPosted: false,
        submission: 'submitted',
        approval: { kind: 'notApproved' },
      }),
    ).toBe(t.actionReasons.postNotApproved);
  });

  it('승인됐으면 잠그지 않는다', () => {
    expect(
      postBlockReason({
        isCancelled: false,
        isCancelRequested: false,
        isPosted: false,
        submission: 'submitted',
        approval: { kind: 'approved' },
      }),
    ).toBe(null);
  });

  it('진행을 못 읽었으면 잠그지 않는다', () => {
    expect(
      postBlockReason({
        isCancelled: false,
        isCancelRequested: false,
        isPosted: false,
        submission: 'submitted',
        approval: { kind: 'unread' },
      }),
    ).toBe(null);
  });

  it('상신 여부를 확인할 수 없으면 잠그지 않는다', () => {
    expect(
      postBlockReason({
        isCancelled: false,
        isCancelRequested: false,
        isPosted: false,
        submission: 'unusable',
        approval: { kind: 'judgePending' },
      }),
    ).toBe(null);
  });

  it('미상신이면 승인 사유보다 상신 사유가 앞선다', () => {
    expect(
      postBlockReason({
        isCancelled: false,
        isCancelRequested: false,
        isPosted: false,
        submission: 'notSubmitted',
        approval: { kind: 'notApproved' },
      }),
    ).toBe(t.actionReasons.postNeedsSubmission);
  });

  it('처리 전에는 잠그는 갈래가 둘뿐이다 — 도착지 축으로 새로 잠그지 않는다', () => {
    const ALL_SUBMISSIONS: Record<Submission['kind'], true> = {
      notSubmitted: true,
      submitted: true,
      unusable: true,
    };
    const ALL_APPROVALS: Record<PostApproval['kind'], true> = {
      judgePending: true,
      notApproved: true,
      approved: true,
      unread: true,
    };
    const submissions = Object.keys(ALL_SUBMISSIONS) as Submission['kind'][];
    const approvals = Object.keys(ALL_APPROVALS) as PostApproval['kind'][];
    const locked: string[] = [];

    for (const submission of submissions) {
      for (const kind of approvals) {
        if (
          postBlockReason({
            isCancelled: false,
            isCancelRequested: false,
            isPosted: false,
            submission,
            approval: { kind },
          }) !== null
        ) {
          locked.push(`${submission}/${kind}`);
        }
      }
    }

    expect(locked.sort()).toEqual(
      [
        'notSubmitted/judgePending',
        'notSubmitted/notApproved',
        'notSubmitted/approved',
        'notSubmitted/unread',
        'submitted/notApproved',
        'unusable/notApproved',
      ].sort(),
    );
  });

  it('처리 게이트의 입력이 취소 · 처리 여부와 승인 축 둘뿐이다', () => {
    const input: PostGateInput = {
      isCancelled: false,
      isCancelRequested: false,
      isPosted: false,
      submission: 'submitted',
      approval: { kind: 'approved' },
    };

    expect(Object.keys(input).sort()).toEqual([
      'approval',
      'isCancelRequested',
      'isCancelled',
      'isPosted',
      'submission',
    ]);
  });
});
