import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
} from '../../test/api-harness';
import { DisposalBatchDialog } from './batch-dialog';
import { DisposalRequestDialog } from './request-dialog';

/**
 * 화면 단위 시험.
 *
 * ⭐ **가장 값진 단언은 「무엇이 나가는가」다** — 되돌릴 수 없는 폐기라, 화면이 그리는 모습보다
 * 서버로 나가는 본문이 맞는지가 먼저다.
 */

const t = messages.productDisposalRequest;

/** 제목 옆 ⓘ 의 문장이 제목 이름 뒤에 붙는다(관리웹 정리 시안 A) — 제목은 이름의 앞머리로 집는다. */
const titled = (title: string) => (name: string) => name.startsWith(title);

const DECISION = {
  dispositionDecisionId: 7001,
  nonconformanceId: 3001,
  nonconformanceNo: 'NC-2026-0071',
  dispositionTypeCode: 'SCRAP' as const,
  decisionQty: 40,
  uomId: 3,
  reason: '재작업 불가 — 변형 손상',
  decidedBy: 12,
  decidedByName: '김품질',
  decidedAt: '2026-09-07T10:00:00+09:00',
  lotId: 9001,
  lotNo: 'FG-0288',
  itemId: 501,
  followUpStatusCode: 'NOT_STARTED' as const,
  followUpQty: 0,
};

const page = { page: 1, size: 50, totalElements: 1, totalPages: 1 };

/** 계약의 `CodeValue` 그대로 만든다 — 필드 이름이 어긋나면 화면이 「이름 없음」만 보인다. */
const codeValues = (values: { code: string; codeName: string }[]) => ({
  items: values.map((one, index) => ({
    codeValueId: index + 1,
    codeGroupId: 1,
    code: one.code,
    codeName: one.codeName,
    displayOrder: index,
    isActive: true,
  })),
  page,
});

const DETAIL = {
  goodsIssue: {
    goodsIssueId: 4001,
    goodsIssueNo: 'GI-2026-000401',
    issueTypeCode: 'OTHER',
    sourceDocumentTypeCode: 'DISPOSITION_DECISION',
    sourceDocumentId: 7001,
    sourceWarehouseId: 11,
    issuedAt: '2026-09-09T10:00:00+09:00',
    statusCode: 'REGISTERED',
    approvalRequestId: 5001,
  },
  lines: [],
};

interface StubOptions {
  onCreate?: (request: Request) => void;
  onSubmit?: (request: Request) => void;
  balances?: unknown[];
  /** 상신 응답 상태. 실패 뒤 재시도를 재현할 때 쓴다. */
  submitStatus?: number;
  /** 이력 목록에 실을 전표. 전기 경로를 재현할 때 쓴다. */
  historyRows?: unknown[];
  onPost?: (request: Request) => void;
  postStatus?: number;
  /** 전표 생성 응답을 400 으로 떨어뜨릴 때 쓴다 — 오류가 어디에 서는지 본다. */
  createStatus?: number;
  createError?: unknown;
  /** 전기 응답을 붙들어 「보내는 중」을 유지한다. */
  holdPost?: boolean;
  /** 폐기 거래처가 하나도 없다 — 거래처 칸이 잠기는지 본다. */
  noPartners?: boolean;
  /** 처리 대기 판정 목록. 없으면 `DECISION` 하나. */
  decisions?: unknown[];
  /** 결재 요청 상태 — 없으면 승인 완료. `fail` 이면 읽기 실패. */
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'fail';
  /** 전표 생성을 앞 N 번만 실패시킨다(나머지는 성공) — 판정마다 전표의 일부 실패를 본다. */
  failCreateFirst?: number;
}

/** 전기 응답을 «끝나지 않게» 붙든다 — 「보내는 중」 상태를 재려면 응답이 오면 안 된다. */
const never = (): Promise<Response> => new Promise<Response>(() => undefined);

const buildFetch = (options: StubOptions = {}): StubFetch => {
  const routes = createStubFetch([
    {
      match: (r) => r.url.includes('/quality/disposition-decisions'),
      respond: () => jsonResponse({ items: options.decisions ?? [DECISION], page }),
    },
    {
      match: (r) => r.url.includes('/inventory/balances'),
      respond: (r) =>
        jsonResponse({
          items: (options.balances as { lotId?: number }[] | undefined)?.filter(
            (one) =>
              String(one.lotId) === (new URL(r.url).searchParams.get('lotId') ?? String(one.lotId)),
          ) ?? [
            {
              groupBy: 'LOCATION',
              itemId: 501,
              lotId: 9001,
              warehouseId: 11,
              locationId: 77,
              ownershipTypeCode: 'OWNED',
              onHandQty: 40,
              reservedQty: 0,
              pickedQty: 0,
              blockedQty: 0,
              availableQty: 40,
              uomId: 3,
            },
          ],
          page,
        }),
    },
    {
      match: (r) => r.url.includes('/app/approval-routes'),
      respond: () =>
        jsonResponse({
          items: [
            {
              approvalRouteId: 1,
              approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
              businessUnitId: null,
              isActive: true,
            },
          ],
          page,
        }),
    },
    {
      match: (r) => r.url.includes('codeGroupCode=ISSUE_TYPE'),
      respond: () => jsonResponse(codeValues([{ code: 'OTHER', codeName: '기타출고' }])),
    },
    {
      match: (r) => r.url.includes('codeGroupCode=GOODS_ISSUE_REASON'),
      respond: () =>
        jsonResponse(codeValues([{ code: 'DEFECT_AFTER_RECEIPT', codeName: '입고 후 불량' }])),
    },
    {
      match: (r) => r.url.includes('/mdm/partners'),
      respond: () =>
        jsonResponse({
          items:
            options.noPartners === true
              ? []
              : [{ partnerId: 303, partnerCode: 'P-303', partnerName: '한빛폐기물' }],
          page,
        }),
    },
    {
      /*
       * 품목은 **번호마다 상세**를 부른다(`GET /mdm/items/{itemId}`) — 목록이 아니다.
       * 응답이 `{ item, editability }` 봉투라는 것까지 여기서 굳힌다.
       */
      match: (r) => r.url.includes('/mdm/items/501'),
      respond: () =>
        jsonResponse({
          item: { itemId: 501, itemCode: 'FG-501', itemName: '합성 완제품 가', isActive: true },
          editability: {},
        }),
    },
    { match: (r) => r.url.includes('/mdm/uoms'), respond: () => jsonResponse({ items: [], page }) },
    {
      match: (r) => r.method === 'POST' && r.url.endsWith('/logistics/goods-issues'),
      respond: (request) => {
        options.onCreate?.(request.clone());

        if (options.createStatus !== undefined) {
          return jsonResponse(options.createError, { status: options.createStatus });
        }
        if (options.failCreateFirst !== undefined && options.failCreateFirst > 0) {
          options.failCreateFirst -= 1;
          return jsonResponse(
            { errors: [{ scope: 'screen', code: 'BAD', message: '전표를 만들 수 없습니다' }] },
            { status: 400 },
          );
        }

        return jsonResponse(
          {
            goodsIssue: {
              goodsIssueId: 4001,
              goodsIssueNo: 'GI-2026-000401',
              issueTypeCode: 'OTHER',
              sourceDocumentTypeCode: 'DISPOSITION_DECISION',
              sourceDocumentId: 7001,
              sourceWarehouseId: 11,
              issuedAt: '2026-09-09T10:00:00+09:00',
              statusCode: 'REGISTERED',
            },
            lines: [],
          },
          { status: 201, headers: { ETag: 'W/"7"' } },
        );
      },
    },
    {
      match: (r) => r.url.includes('/app/approval-requests/'),
      respond: () =>
        options.approvalStatus === 'fail'
          ? jsonResponse({}, { status: 500 })
          : jsonResponse({
              request: {
                approvalRequestId: 5001,
                approvalRequestNo: 'AR-5001',
                approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
                requestedBy: 1,
                requestedByName: '요청자',
                requestedAt: '2026-09-09T10:00:00+09:00',
                statusCode: options.approvalStatus ?? 'APPROVED',
                reason: '폐기',
                target: { targetTypeCode: 'GOODS_ISSUE', targetId: 4001 },
                currentStepNo: null,
                totalStepNo: 1,
                isMyTurn: false,
              },
              steps: [],
            }),
    },
    {
      match: (r) => r.url.includes(':request-approval'),
      respond: (request) => {
        options.onSubmit?.(request.clone());
        return jsonResponse({}, { status: options.submitStatus ?? 202 });
      },
    },
    {
      match: (r) => r.method === 'POST' && r.url.includes(':post'),
      respond: (request) => {
        options.onPost?.(request.clone());

        return options.postStatus === undefined || options.postStatus === 200
          ? jsonResponse(DETAIL.goodsIssue)
          : jsonResponse(
              { errors: [{ scope: 'screen', code: 'NOT_APPROVED', message: '승인 전입니다' }] },
              { status: options.postStatus },
            );
      },
    },
    {
      /* 상세 — **잠금 토큰이 여기 앉는다.** ETag 가 없으면 전기가 서지 않는다. */
      match: (r) => /\/logistics\/goods-issues\/\d+$/.test(new URL(r.url).pathname),
      respond: () =>
        jsonResponse(
          {
            ...DETAIL,
            lines: [
              {
                goodsIssueLineId: 1,
                goodsIssueId: 4001,
                lineNo: 1,
                itemId: 501,
                lotId: 9001,
                lotNo: 'FG-0288',
                issueQty: 40,
                uomId: 3,
                sourceLocationId: 77,
              },
            ],
          },
          { headers: { ETag: 'W/"9"' } },
        ),
    },
    {
      match: (r) => r.url.includes('/logistics/goods-issues'),
      respond: () => jsonResponse({ items: options.historyRows ?? [], page }),
    },
  ]);

  return async (request) => {
    if (options.holdPost === true && request.url.includes(':post')) {
      options.onPost?.(request.clone());
      return never();
    }

    return routes(request);
  };
};

const openScreen = (options: StubOptions = {}, route = '/') =>
  renderWithProviders(
    <DisposalBatchDialog scope="product" onClose={() => undefined} onChanged={() => undefined} />,
    { fetch: buildFetch(options), route },
  );

/** 현황 관리 [폐기 요청]처럼 판정 하나로 연 요청 창 — 전표 하나 · 상신 하나(종전 그대로). */
const openSingleDialog = (options: StubOptions = {}) => {
  const user = userEvent.setup();
  renderWithProviders(
    <DisposalRequestDialog
      open
      decisionId={7001}
      lotId={9001}
      onClose={() => undefined}
      onDone={() => undefined}
    />,
    { fetch: buildFetch(options) },
  );
  return user;
};

/** [일괄 폐기] 팝업의 처리 이력이 본문이고, 요청은 머리 줄 [폐기 요청]이 여는 창에서 한다(omf-all-around#395). */
const openRequestDialog = async (options: StubOptions = {}) => {
  const user = userEvent.setup();
  openScreen(options);
  await user.click(await screen.findByRole('button', { name: t.request.open }));

  return user;
};

/**
 * 폐기 사유를 고른다.
 *
 * ⚠ DS `Select` 는 네이티브 `<select>` 가 아니라 «열고 고르는» 콤보박스다 — `selectOptions` 로는
 * 조작되지 않는다. 저장소의 다른 화면 시험이 쓰는 방식을 그대로 쓴다.
 */
const pickReason = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(await screen.findByRole('combobox', { name: t.issue.reasonLabel }));
  await user.click(await screen.findByRole('option', { name: '입고 후 불량' }));
};

/**
 * 「승인 요청」을 눌러 **확인 창까지 통과한다.**
 *
 * ⭐ 되돌릴 수 없는 쓰기라 창이 한 겹 서 있다 — 시험도 사용자가 지나는 길을 그대로 지난다.
 */
const submitRequest = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.request.submit }));

  /* ⚠ 창의 확인 버튼과 화면 버튼이 같은 문구다 — 확인 창 «안»에서 집는다. */
  const dialog = await screen.findByRole('dialog', { name: t.confirm.title });

  await user.click(within(dialog).getByRole('button', { name: t.confirm.submit }));
};

describe('[일괄 폐기] 팝업 — 폐기 요청', () => {
  /**
   * **품목 이름은 번호마다 상세로 푼다**(omf-all-around#37).
   *
   * 목록 첫 쪽(계약 기본 50건)으로 풀던 때는 그 쪽 밖의 품목이 전부 「알 수 없음」으로 섰고,
   * 그 문구는 *값이 잘못됐다*는 뜻이라 사용자에게 정반대로 읽혔다(G-9).
   */
  it('대상 표의 품목을 품목코드 · 품목명 두 칸으로 낸다', async () => {
    await openRequestDialog();

    expect(await screen.findByText('합성 완제품 가')).toBeInTheDocument();
    expect(screen.getByText('FG-501')).toBeInTheDocument();
    /* 짝 방향 — 이름 자리가 「알 수 없음」으로 남지 않는다. */
    expect(screen.queryByText(messages.common.reference.unknown)).not.toBeInTheDocument();
  });

  /** ⭐ 처분 사유를 요청 사유의 기본값으로 인용한다(§5-5) — 승인자가 판정 근거를 바로 본다. */
  it('대상을 고르면 처분 사유가 요청 사유에 채워진다', async () => {
    const user = await openRequestDialog();

    const row = await screen.findByRole('checkbox', { name: 'FG-0288 선택' });
    await user.click(row);

    await waitFor(() =>
      expect(screen.getByLabelText(t.request.reasonLabel)).toHaveValue('재작업 불가 — 변형 손상'),
    );
  });

  /**
   * ⛔ **상신 본문에 사유가 실려야 한다**(통지 #675 §3).
   *
   * 화면 끝에서 끝까지 눌러 **실제로 나가는 두 본문**을 잡는다 — 조립 함수만 검사하면 화면이
   * 그것을 부르지 않아도 통과한다.
   */
  it('승인 요청을 누르면 전표를 만들고 사유를 실어 상신한다', async () => {
    const creates: Request[] = [];
    const submits: Request[] = [];
    const user = await openRequestDialog({
      onCreate: (r) => creates.push(r),
      onSubmit: (r) => submits.push(r),
    });

    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    await submitRequest(user);

    await waitFor(() => expect(submits).toHaveLength(1));

    const issueBody = (await creates[0]?.json()) as Record<string, unknown>;
    const approvalBody: unknown = await submits[0]?.json();

    expect(issueBody.sourceDocumentTypeCode).toBe('DISPOSITION_DECISION');
    expect(issueBody.postImmediately).toBe(false);
    expect(issueBody.lines).toEqual([
      { itemId: 501, lotId: 9001, issueQty: 40, uomId: 3, sourceLocationId: 77 },
    ]);
    expect(approvalBody).toEqual({ reason: '재작업 불가 — 변형 손상' });
  });

  /**
   * ⛔ **전표는 만들어졌는데 상신만 실패하면 그 판정을 다시 «요청»하지 않는다**(omf-all-around#395 · 명세 5-2).
   * 다시 요청하면 서버가 「이미 요청했습니다」로 거절한다 — 그 전표에 [다시 상신]하라고 전표 번호와 함께 말한다.
   */
  it('상신만 실패하면 전표 번호와 다시 상신 안내를 보이고 다시 요청 단추를 두지 않는다', async () => {
    const creates: Request[] = [];
    const user = await openRequestDialog({
      onCreate: (r) => creates.push(r),
      submitStatus: 504,
    });

    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    await submitRequest(user);

    expect(await screen.findByText(t.batch.summary(0, 1))).toBeInTheDocument();
    expect(
      screen.getByText(`FG-0288 — ${t.batch.submitFailed('GI-2026-000401')}`),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.batch.retryFailed })).toBeNull();
    expect(creates).toHaveLength(1);
  });

  /** ⛔ 여러 판정을 전표 하나로 묶으면 둘째 판정부터 연결이 빠진다(명세 5-2) — 판정마다 전표 · 상신이 하나씩. */
  it('여러 판정을 고르면 판정마다 전표를 만들고 하나씩 상신한다', async () => {
    const creates: Request[] = [];
    const submits: Request[] = [];
    const second = {
      ...DECISION,
      dispositionDecisionId: 7002,
      lotId: 9002,
      lotNo: 'FG-0289',
      decisionQty: 10,
    };
    const user = await openRequestDialog({
      onCreate: (r) => creates.push(r),
      onSubmit: (r) => submits.push(r),
      decisions: [DECISION, second],
      balances: [
        {
          groupBy: 'LOCATION',
          itemId: 501,
          lotId: 9001,
          warehouseId: 11,
          locationId: 77,
          ownershipTypeCode: 'OWNED',
          onHandQty: 40,
          reservedQty: 0,
          pickedQty: 0,
          blockedQty: 0,
          availableQty: 40,
          uomId: 3,
        },
        {
          groupBy: 'LOCATION',
          itemId: 501,
          lotId: 9002,
          warehouseId: 11,
          locationId: 78,
          ownershipTypeCode: 'OWNED',
          onHandQty: 10,
          reservedQty: 0,
          pickedQty: 0,
          blockedQty: 0,
          availableQty: 10,
          uomId: 3,
        },
      ],
    });

    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: 'FG-0289 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    await submitRequest(user);

    await waitFor(() => expect(submits).toHaveLength(2));
    const bodies = (await Promise.all(creates.map((r) => r.json()))) as Record<string, unknown>[];

    expect(bodies.map((body) => body.sourceDocumentId)).toEqual([7001, 7002]);
    expect(bodies.map((body) => body.lines)).toEqual([
      [{ itemId: 501, lotId: 9001, issueQty: 40, uomId: 3, sourceLocationId: 77 }],
      [{ itemId: 501, lotId: 9002, issueQty: 10, uomId: 3, sourceLocationId: 78 }],
    ]);
    expect(creates[0]?.headers.get('Idempotency-Key')).not.toBe(
      creates[1]?.headers.get('Idempotency-Key'),
    );
  });

  /**
   * 일부만 실패하면 「N건 요청 · 실패 M건」과 실패한 판정을 보이고, 실패한 것만 다시 보낸다. 다시 보낼 때 그 판정의
   * 키와 시각이 같아야 앞 요청이 실제로 적용됐었어도 전표가 두 벌 생기지 않는다.
   */
  it('전표를 못 만든 판정만 다시 요청하고, 같은 키 · 같은 본문으로 보낸다', async () => {
    const creates: Request[] = [];
    const user = await openRequestDialog({
      onCreate: (r) => creates.push(r),
      failCreateFirst: 1,
    });

    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    await submitRequest(user);

    expect(await screen.findByText(t.batch.summary(0, 1))).toBeInTheDocument();
    expect(screen.getByText('FG-0288 — 전표를 만들 수 없습니다')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.batch.retryFailed }));
    await waitFor(() => expect(creates).toHaveLength(2));

    expect(creates[1]?.headers.get('Idempotency-Key')).toBe(
      creates[0]?.headers.get('Idempotency-Key'),
    );
    const [first, again] = (await Promise.all(creates.map((r) => r.json()))) as unknown[];
    expect(again).toEqual(first);
  });

  /**
   * ⛔ **서버가 칸 옆에 놓으라고 준 오류가 «어디에도» 안 보이면 안 된다.**
   *
   * `knownFields` 에 이름을 적으면 공통 훅이 그 오류를 인라인 몫으로 빼는데, 화면이 안 내면
   * **배너에서도 빠진다.** 저장소가 같은 함정을 문장으로 못박아 둔 자리다.
   */
  it('필드 범위 오류를 칸 옆에 낸다', async () => {
    const user = openSingleDialog({
      createStatus: 400,
      createError: {
        errors: [
          {
            scope: 'field',
            field: 'reasonCode',
            code: 'INVALID',
            message: '쓸 수 없는 사유입니다',
          },
        ],
      },
    });

    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    /* 판정 하나로 연 창은 확인 창 없이 바로 보낸다(종전 그대로). */
    await user.click(await screen.findByRole('button', { name: t.request.submit }));

    /*
     * ⛔ **「보인다」로 끝내지 않는다.** 배너로 떨어져도 화면 어딘가에는 보이므로 그 단언은
     * 인라인 연결을 통째로 걷어도 통과한다(실측). **칸에 매였는지**를 잡는다.
     */
    const message = await screen.findByText('쓸 수 없는 사유입니다');

    /*
     * ⭐ **오류 글이 칸의 «이름»에 들어간다** — DS `Select` 가 `aria-describedby` 를 받지
     * 않아 그것이 유일한 길이다. 이름으로 집히면 소리로 읽는 사람에게도 닿는다.
     */
    const field = screen.getByRole('combobox', {
      name: `${t.issue.reasonLabel} 쓸 수 없는 사유입니다`,
    });

    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(message.id).not.toBe('');
  });

  /**
   * ⛔ **고친 칸의 서버 오류가 남으면 안 된다.**
   *
   * 지우지 않으면 400 을 받은 칸을 고치는 순간에도 붉은 글씨가 그 자리에 남아, 사용자는
   * 무엇을 더 고쳐야 하는지 모른다.
   */
  it('오류가 난 칸을 고치면 그 오류가 사라진다', async () => {
    const user = openSingleDialog({
      createStatus: 400,
      createError: {
        errors: [
          { scope: 'field', field: 'reason', code: 'INVALID', message: '사유가 너무 짧습니다' },
        ],
      },
    });

    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    /* 판정 하나로 연 창은 확인 창 없이 바로 보낸다(종전 그대로). */
    await user.click(await screen.findByRole('button', { name: t.request.submit }));

    expect(await screen.findByText('사유가 너무 짧습니다')).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.request.reasonLabel), '더 적는다');

    await waitFor(() => expect(screen.queryByText('사유가 너무 짧습니다')).not.toBeInTheDocument());
  });

  /** ⛔ 칸이 없는 자리의 오류는 «배너»로 올라와야 한다 — 인라인 몫으로 빼면 사라진다. */
  it('칸이 없는 자리의 오류는 배너로 낸다', async () => {
    const user = openSingleDialog({
      createStatus: 400,
      createError: {
        errors: [
          {
            scope: 'field',
            field: 'sourceDocumentTypeCode',
            code: 'INVALID',
            message: '원천 문서 유형이 올바르지 않습니다',
          },
        ],
      },
    });

    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    /* 판정 하나로 연 창은 확인 창 없이 바로 보낸다(종전 그대로). */
    await user.click(await screen.findByRole('button', { name: t.request.submit }));

    expect(await screen.findByText('원천 문서 유형이 올바르지 않습니다')).toBeInTheDocument();
  });

  /**
   * ⛔ **한 LOT 이 여러 자리에 있으면 막고 사유를 말한다.**
   *
   * 첫 줄을 집으면 조용히 틀린 선반에서 빠진다. **막힌다**가 아니라 **왜 막혔는가**를 잡는다.
   */
  it('LOT 이 여러 위치에 나뉘어 있으면 그 사유로 요청을 막는다', async () => {
    const user = await openRequestDialog({
      balances: [
        {
          groupBy: 'LOCATION',
          itemId: 501,
          lotId: 9001,
          warehouseId: 11,
          locationId: 77,
          ownershipTypeCode: 'OWNED',
          onHandQty: 20,
          reservedQty: 0,
          pickedQty: 0,
          blockedQty: 0,
          availableQty: 20,
          uomId: 3,
        },
        {
          groupBy: 'LOCATION',
          itemId: 501,
          lotId: 9001,
          warehouseId: 11,
          locationId: 78,
          ownershipTypeCode: 'OWNED',
          onHandQty: 20,
          reservedQty: 0,
          pickedQty: 0,
          blockedQty: 0,
          availableQty: 20,
          uomId: 3,
        },
      ],
    });

    /*
     * ⭐ **채울 것을 먼저 채운다.** 게이트가 「먼저 채울 것을 먼저 말한다」라서, 사유를
     * 비워 두면 자리 사유가 아니라 사유 입력이 뜬다 — 그러면 이 시험이 엉뚱한 것을 잡는다.
     */
    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);

    expect(await screen.findByText(t.placement.split)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.request.submit })).toBeDisabled();
  });

  /** 처리 이력이 본문이다 — 탭 없이 화면에 들어오면 바로 선다(omf-all-around#375). */
  /* 처리 이력 제목 · 안내 없이 조회 상자와 목록이 선다 — 다른 화면의 조회 상자와 같은 모양(omf-all-around#395 사용자 지시). */
  it('조회 상자와 전표 목록이 따로 서고 처리 이력 제목 · 안내는 없다', async () => {
    openScreen();

    expect(await screen.findByRole('table', { name: t.panes.history })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: t.search.label })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: titled(t.panes.history) })).toBeNull();
    expect(screen.queryByRole('button', { name: t.history.mixedNotice })).toBeNull();
  });

  /* 처리를 기다리는 폐기 판정이 없으면 [폐기 요청]을 세우지 않는다 — 빈 요청 창을 띄우지 않는다(사용자 지시). */
  it('요청할 판정이 없으면 [폐기 요청] 단추가 없다', async () => {
    openScreen({ decisions: [] });

    await screen.findByRole('table', { name: t.panes.history });
    await waitFor(() => expect(screen.queryByRole('button', { name: t.request.open })).toBeNull());
  });

  /** 요청 창은 [폐기 요청]을 누를 때만 선다 — 열기 전에는 폐기 대상 목록이 없다. */
  it('창을 열기 전에는 폐기 대상 목록이 없다', async () => {
    openScreen();

    await screen.findByRole('table', { name: t.panes.history });

    expect(
      screen.queryByRole('heading', { name: titled(t.panes.targets) }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.request.open })).toBeInTheDocument();
  });

  /* 고를 거래처가 없으면 거래처 칸을 빼고 자체 폐기만 둔다(사용자 지시 2026-12-02). */
  it('폐기 거래처가 없으면 거래처 칸 없이 자체 폐기가 켜져 고정되고 안내가 보인다', async () => {
    await openRequestDialog({ noPartners: true });

    const dialog = await screen.findByRole('dialog', { name: t.panes.request });
    const self = await within(dialog).findByRole('checkbox', { name: t.issue.selfDisposal });
    await waitFor(() => expect(self).toBeChecked());
    expect(self).toBeDisabled();
    expect(within(dialog).getByText(t.issue.noPartnerNote)).toBeVisible();
    await waitFor(() => expect(within(dialog).queryByLabelText(t.issue.partnerLabel)).toBeNull());
  });

  /** 재등록 창과 맞춰 확인 단추 옆 「확정하면 취소할 수 없습니다.」를 두지 않는다(사용자 지시 2026-12-02). */
  it('요청 창에 취소 불가 안내 줄을 두지 않는다', async () => {
    await openRequestDialog();

    const dialog = await screen.findByRole('dialog', { name: t.panes.request });

    expect(within(dialog).queryByText('확정하면 취소할 수 없습니다.')).toBeNull();
  });

  /**
   * ⛔ **요청 탭에 전기 버튼을 두지 않는다.**
   *
   * 전기는 «고른 전표»에 거는 조작인데, 요청을 올리면 초안이 비어 걸 대상이 남지 않는다.
   * 사용자는 승인 뒤 다시 와서 「처리 이력」에서 고른다(§5-4).
   */
  it('요청 창에는 기타출고 처리 버튼을 두지 않는다', async () => {
    await openRequestDialog();

    await screen.findByRole('heading', { name: titled(t.panes.targets) });

    expect(
      within(screen.getByRole('dialog', { name: t.panes.request })).queryByRole('button', {
        name: t.issue.submit,
      }),
    ).not.toBeInTheDocument();
  });

  /** ⛔ 승인·반려는 이 화면에 없다(J-10). 요청 창의 결재선 옆 ⓘ 안내는 걷었다(사용자 지시 2026-12-02). */
  it('승인·반려 버튼을 두지 않고, 요청 창에는 결재함 안내를 두지 않는다', async () => {
    await openRequestDialog();

    await screen.findByRole('heading', { name: titled(t.panes.targets) });

    expect(
      within(screen.getByRole('dialog', { name: t.panes.request })).queryByRole('button', {
        name: t.approvalWhere,
      }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '반려' })).not.toBeInTheDocument();
  });

  /**
   * ⛔ 폐기 «계정»을 묻지 않는다 — 회계는 이 시스템 밖이다(DR-009). 묻는 칸이 없을 뿐, 그 사정과
   * 철회 경로가 없다는 사실을 늘 적어 두지 않는다(관리웹 정리 시안 A — 철회는 확인 창이 말한다).
   */
  it('폐기 계정을 묻지 않고, 개발 사정 문장도 두지 않는다', async () => {
    await openRequestDialog();

    await screen.findByRole('heading', { name: titled(t.panes.targets) });

    expect(screen.queryByRole('textbox', { name: /계정/ })).toBeNull();
    expect(screen.queryByText(/회계 처리는 밖에서/)).toBeNull();
    expect(screen.queryByText(/철회하는 길은 없습니다/)).toBeNull();
    /* 칸 아래 늘 서던 안내는 라벨 옆 ⓘ 로 읽힌다. */
    expect(screen.getByRole('button', { name: t.request.reasonHelp })).toBeInTheDocument();
    expect(screen.queryByText(t.request.reasonHelp)).toBeNull();
  });

  /** §5-2 — 판정이 선행이라는 사실은 「폐기 대상」 제목 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */
  it('판정 없이 폐기할 수 없다는 사실을 적는다', async () => {
    await openRequestDialog();

    const dialog = await screen.findByRole('dialog', { name: t.panes.request });

    expect(
      within(dialog).getByRole('button', { name: t.targets.judgmentRequired }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(t.targets.judgmentRequired)).toBeNull();
  });
});

describe('[일괄 폐기] 팝업 — 전표 상태별 다음 단추(명세 5장)', () => {
  const openHistory = (over: StubOptions = {}) =>
    openScreen({ historyRows: [DETAIL.goodsIssue], ...over });
  /* 줄을 누른다 — 체크할 수 있는 전표면 체크, 아니면 그 줄 하나를 고른다(파란 줄 · omf-all-around#395). */
  const pickRow = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('cell', { name: DETAIL.goodsIssue.goodsIssueNo }));
  };
  const confirmPost = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: t.issue.submit }));
    const dialog = await screen.findByRole('dialog', { name: t.postConfirm.title });
    await within(dialog).findByText(/FG-0288 · 40/);
    await user.click(within(dialog).getByRole('button', { name: t.postConfirm.submit }));
  };

  it('전표를 고르기 전에는 고르라는 안내만 내고 출고 단추가 없다', async () => {
    openHistory();

    expect(await screen.findByText(t.tab.pickRow)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.issue.submit })).toBeNull();
  });

  it('결재 칸에 전표마다의 결재 상태를 보인다', async () => {
    openHistory({ approvalStatus: 'PENDING' });

    expect(await screen.findByText(t.state.waiting)).toBeInTheDocument();
    expect(screen.getByText(t.state.notPosted)).toBeInTheDocument();
  });

  /** ⛔ 전표 전체가 되돌릴 수 없게 나간다 — 확인 창에 전표의 모든 LOT · 수량을 보이고 [출고]를 눌러야 나간다(명세 4-1). */
  it('승인 완료면 확인 창을 거쳐 전기 요청이 나간다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    openHistory({ onPost: (r) => posts.push(r) });

    await pickRow(user);
    await user.click(await screen.findByRole('button', { name: t.issue.submit }));
    const dialog = await screen.findByRole('dialog', { name: t.postConfirm.title });
    expect(within(dialog).getByText(t.postConfirm.irreversible)).toBeInTheDocument();
    expect(posts).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: t.postConfirm.submit }));
    await waitFor(() => expect(posts).toHaveLength(1));

    const body = (await posts[0]?.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['businessDate', 'occurredAt']);
    expect(posts[0]?.headers.get('If-Match')).toBe('W/"9"');
  });

  it('확인 창에서 취소하면 전기 요청이 나가지 않는다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    openHistory({ onPost: (r) => posts.push(r) });

    await pickRow(user);
    await user.click(await screen.findByRole('button', { name: t.issue.submit }));
    const dialog = await screen.findByRole('dialog', { name: t.postConfirm.title });
    await user.click(within(dialog).getByRole('button', { name: t.postConfirm.cancel }));

    expect(screen.queryByRole('dialog', { name: t.postConfirm.title })).toBeNull();
    expect(posts).toHaveLength(0);
  });

  /* 여러 줄을 고르면 승인이 끝난 출고 전 전표만 한꺼번에 출고한다 — 전표마다 따로 잠금 토큰 · 멱등 키(사용자 지시). */
  it('여러 전표를 고르면 확인 창을 거쳐 전표마다 전기 요청이 나간다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    const rows = [51, 52].map((id) => ({
      ...DETAIL.goodsIssue,
      goodsIssueId: id,
      goodsIssueNo: `GI-0000-00${String(id)}`,
    }));
    openScreen({ historyRows: rows, onPost: (r) => posts.push(r) });

    for (const no of ['GI-0000-0051', 'GI-0000-0052'])
      await user.click(await screen.findByRole('checkbox', { name: t.tab.checkRow(no) }));
    expect(await screen.findByText(t.batchPost.selected(2))).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: t.batchPost.submit(2) }));
    const dialog = await screen.findByRole('dialog', { name: t.batchPost.confirmTitle });
    expect(posts).toHaveLength(0);
    await within(dialog).findAllByText(/FG-0288 · 40/);
    await user.click(within(dialog).getByRole('button', { name: t.postConfirm.submit }));

    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts.map((r) => new URL(r.url).pathname)).toEqual([
      '/logistics/goods-issues/51:post',
      '/logistics/goods-issues/52:post',
    ]);
    expect(posts[0]?.headers.get('Idempotency-Key')).not.toBe(
      posts[1]?.headers.get('Idempotency-Key'),
    );
    expect(posts[0]?.headers.get('If-Match')).toBe('W/"9"');
  });

  it('머리줄 선택칸은 쪽에서 체크할 수 있는 전표를 모두 고른다', async () => {
    const user = userEvent.setup();
    const rows = [61, 62].map((id) => ({
      ...DETAIL.goodsIssue,
      goodsIssueId: id,
      goodsIssueNo: `GI-0000-00${String(id)}`,
    }));
    openScreen({ historyRows: rows });

    await screen.findByRole('checkbox', { name: t.tab.checkRow('GI-0000-0061') });
    await user.click(screen.getByRole('checkbox', { name: t.tab.checkAll }));

    expect(await screen.findByText(t.batchPost.selected(2))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.batchPost.submit(2) })).toBeEnabled();
  });

  /* 기타출고 · 폐기 요청을 못 하는 전표(결재 대기 등)는 선택칸이 없다 — 누르면 그 줄 하나를 파란 줄로 고르고 정보만 본다(사용자 지시). */
  it('승인 대기 전표는 선택칸 없이 눌러서 결재 진행만 본다', async () => {
    const user = userEvent.setup();
    openHistory({ approvalStatus: 'PENDING' });

    /* 체크 안내는 아이콘 툴팁이다(사용자 지시). */
    expect(await screen.findByRole('button', { name: t.tab.checkGuide })).toBeInTheDocument();
    await screen.findByText(t.state.waiting);
    expect(
      screen.queryByRole('checkbox', { name: t.tab.checkRow(DETAIL.goodsIssue.goodsIssueNo) }),
    ).toBeNull();
    expect(screen.getByRole('checkbox', { name: t.tab.checkAll })).toBeDisabled();

    await pickRow(user);

    expect(await screen.findByText(t.stateNote.waiting)).toBeInTheDocument();
    expect(document.querySelector('.disposal-row-focus[aria-current="true"]')).not.toBeNull();
  });

  it('전기가 실패한 뒤 다시 눌러도 같은 멱등 키로 나간다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    openHistory({ onPost: (r) => posts.push(r), postStatus: 504 });

    await pickRow(user);
    await confirmPost(user);
    await waitFor(() => expect(posts).toHaveLength(1));
    await confirmPost(user);
    await waitFor(() => expect(posts).toHaveLength(2));

    const first = posts[0]?.headers.get('Idempotency-Key');
    expect(first).toBeTruthy();
    expect(posts[1]?.headers.get('Idempotency-Key')).toBe(first);
  });

  it('서버가 출고를 거절하면 그 사유를 배너로 낸다', async () => {
    const user = userEvent.setup();
    openHistory({ postStatus: 400 });

    await pickRow(user);
    await confirmPost(user);

    expect(await screen.findByText('승인 전입니다')).toBeInTheDocument();
  });

  it('승인 대기면 출고 단추 대신 안내 한 줄을 낸다', async () => {
    const user = userEvent.setup();
    openHistory({ approvalStatus: 'PENDING' });

    await pickRow(user);

    expect(await screen.findByText(t.stateNote.waiting)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.issue.submit })).toBeNull();
  });

  it('반려면 출고 단추 대신 새로 요청하라는 안내를 낸다', async () => {
    const user = userEvent.setup();
    openHistory({ approvalStatus: 'REJECTED' });

    await pickRow(user);

    expect(await screen.findByText(t.stateNote.rejected)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.issue.submit })).toBeNull();

    const panel = screen.getByRole('region', { name: t.approval.title });
    await within(panel).findByRole('list', { name: t.approval.historyLabel });

    /* [폐기 요청]은 목록 위 하나뿐이다 — 결재 진행 칸에는 두지 않는다(사용자 지시 · 단추 중복). */
    expect(within(panel).queryByRole('button', { name: t.request.open })).toBeNull();
  });

  it('출고가 끝난 전표는 단추가 없다', async () => {
    const user = userEvent.setup();
    openHistory({ historyRows: [{ ...DETAIL.goodsIssue, statusCode: 'POSTED' }] });

    await pickRow(user);

    /* 처리 상태 라벨이 출고 완료를 말한다 — 같은 말을 안내 줄로 한 번 더 적지 않는다(사용자 지시). */
    const panel = screen.getByRole('region', { name: t.approval.title });
    expect(await within(panel).findByText(t.state.posted)).toBeInTheDocument();
    expect(within(panel).getByText(t.approval.statusLabel)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.issue.submit })).toBeNull();
  });

  it('결재 상태를 못 읽으면 단추를 세우지 않고 다시 시도를 준다', async () => {
    const user = userEvent.setup();
    openHistory({ approvalStatus: 'fail' });

    await pickRow(user);

    expect(await screen.findByText(t.stateNote.failed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.issue.submit })).toBeNull();
  });

  it('처분 판정에서 온 전표가 아니면 단추를 세우지 않는다', async () => {
    const user = userEvent.setup();
    openHistory({
      historyRows: [{ ...DETAIL.goodsIssue, sourceDocumentTypeCode: 'GOODS_RECEIPT' }],
    });

    await pickRow(user);

    expect(await screen.findByText(t.stateNote.other)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.issue.submit })).toBeNull();
  });

  /** 상신 안 된 전표는 같은 전표로 상신한다 — 새 전표를 만들지 않고, 잠금 토큰은 그 전표 상세의 것(명세 5-2). */
  it('상신 안 된 전표는 다시 상신으로 같은 전표에 사유를 실어 상신한다', async () => {
    const user = userEvent.setup();
    const submits: Request[] = [];
    const creates: Request[] = [];
    openHistory({
      onSubmit: (r) => submits.push(r),
      onCreate: (r) => creates.push(r),
      historyRows: [{ ...DETAIL.goodsIssue, approvalRequestId: null }],
    });

    await pickRow(user);
    expect(await screen.findByText(t.stateNote.notSubmitted)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.issue.submit })).toBeNull();

    await user.click(await screen.findByRole('button', { name: t.resubmit.open }));
    const dialog = await screen.findByRole('dialog', { name: t.resubmit.title });
    /* 사유를 넣기 전에는 [상신]이 잠겨 있다(omf-all-around#405). */
    expect(within(dialog).getByRole('button', { name: t.resubmit.submit })).toBeDisabled();
    expect(submits).toHaveLength(0);

    await user.type(within(dialog).getByRole('textbox'), '상신 다시');
    await user.click(within(dialog).getByRole('button', { name: t.resubmit.submit }));

    await waitFor(() => expect(submits).toHaveLength(1));
    expect(submits[0]?.url).toContain('/logistics/goods-issues/4001:request-approval');
    expect(submits[0]?.headers.get('If-Match')).toBe('W/"9"');
    expect(await submits[0]?.json()).toEqual({ reason: '상신 다시' });
    expect(creates).toHaveLength(0);
  });

  it('처리 이력을 전표 번호 · 출고 기간으로 찾는다', async () => {
    const user = userEvent.setup();
    const lists: string[] = [];
    const fetch = buildFetch({ historyRows: [DETAIL.goodsIssue] });
    renderWithProviders(
      <DisposalBatchDialog scope="product" onClose={() => undefined} onChanged={() => undefined} />,
      {
        fetch: (request) => {
          if (request.method === 'GET' && new URL(request.url).pathname.endsWith('/goods-issues')) {
            lists.push(request.url);
          }
          return fetch(request);
        },
      },
    );

    await user.type(await screen.findByLabelText(t.search.q), '0401');
    await user.click(screen.getByRole('button', { name: t.search.submit }));

    await waitFor(() => expect(lists.some((url) => url.includes('q=0401'))).toBe(true));
    expect(lists.at(-1)).toContain('page=1');
  });

  /* 출고일시 정렬 · 한 쪽 건수는 서버가 정한다 — 쪽을 넘겨도 순서가 이어진다(사용자 지시). */
  it('출고일시 머리를 누르면 오래된 순으로, 쪽 크기를 10건으로 바꾸면 10건씩 다시 묻는다', async () => {
    const user = userEvent.setup();
    const lists: string[] = [];
    const fetch = buildFetch({ historyRows: [DETAIL.goodsIssue] });
    renderWithProviders(
      <DisposalBatchDialog scope="product" onClose={() => undefined} onChanged={() => undefined} />,
      {
        fetch: (request) => {
          if (request.method === 'GET' && new URL(request.url).pathname.endsWith('/goods-issues')) {
            lists.push(decodeURIComponent(request.url));
          }
          return fetch(request);
        },
      },
    );

    await screen.findByRole('table', { name: t.panes.history });
    expect(lists.at(-1)).toContain('sort=issuedAt,desc');
    expect(lists.at(-1)).toContain('size=50');

    await user.click(
      within(
        screen.getByRole('columnheader', { name: new RegExp(t.history.fields.issuedAt) }),
      ).getByRole('button'),
    );
    await waitFor(() => expect(lists.at(-1)).toContain('sort=issuedAt,asc'));

    await user.click(
      screen.getByRole('combobox', { name: messages.screenPatterns.pageNav.pageSize }),
    );
    await user.click(
      await screen.findByRole('option', {
        name: messages.screenPatterns.pageNav.pageSizeOption(10),
      }),
    );
    await waitFor(() => expect(lists.at(-1)).toContain('size=10'));
    expect(lists.at(-1)).toContain('sort=issuedAt,asc');
  });

  it('줄 아무 곳이나 누르면 그 줄이 골라지고, 다시 누르면 풀린다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <DisposalBatchDialog scope="product" onClose={() => undefined} onChanged={() => undefined} />,
      { fetch: buildFetch({ historyRows: [DETAIL.goodsIssue] }) },
    );

    const table = await screen.findByRole('table', { name: t.panes.history });
    const row = within(table).getAllByRole('row')[1]!;
    await user.click(within(row).getAllByRole('cell').at(-1)!);
    expect(within(row).getByRole('checkbox')).toBeChecked();
    await user.click(within(row).getAllByRole('cell').at(-1)!);
    expect(within(row).getByRole('checkbox')).not.toBeChecked();
  });

  /* 팝업 안 「⋯」(배치)는 뒤 화면 탭 줄로 가지 않는다 — 뒤 화면에 「⋯」이 하나 더 생기던 결함(사용자 지시). */
  it('배치 「⋯」은 탭 줄이 있어도 팝업 안(제목 줄)에 선다', async () => {
    const hub = document.createElement('div');
    hub.id = 'hub-actions';
    document.body.append(hub);
    try {
      renderWithProviders(
        <DisposalBatchDialog
          scope="product"
          onClose={() => undefined}
          onChanged={() => undefined}
        />,
        { fetch: buildFetch({ historyRows: [DETAIL.goodsIssue] }) },
      );

      const dialog = await screen.findByRole('dialog', { name: t.batch.title });
      await screen.findByRole('table', { name: t.panes.history });
      expect(hub.childElementCount).toBe(0);
      expect(dialog.querySelector('button[aria-expanded]')).not.toBeNull();
    } finally {
      hub.remove();
    }
  });
});
