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
import { ProductDisposalRequestScreen } from './screen';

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
    statusCode: 'DRAFT',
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
}

/** 전기 응답을 «끝나지 않게» 붙든다 — 「보내는 중」 상태를 재려면 응답이 오면 안 된다. */
const never = (): Promise<Response> => new Promise<Response>(() => undefined);

const buildFetch = (options: StubOptions = {}): StubFetch => {
  const routes = createStubFetch([
    {
      match: (r) => r.url.includes('/quality/disposition-decisions'),
      respond: () => jsonResponse({ items: [DECISION], page }),
    },
    {
      match: (r) => r.url.includes('/inventory/balances'),
      respond: () =>
        jsonResponse({
          items: options.balances ?? [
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
              statusCode: 'DRAFT',
            },
            lines: [],
          },
          { status: 201, headers: { ETag: 'W/"7"' } },
        );
      },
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
      respond: () => jsonResponse(DETAIL, { headers: { ETag: 'W/"9"' } }),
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
  renderWithProviders(<ProductDisposalRequestScreen />, { fetch: buildFetch(options), route });

/** 처리 이력이 본문이고, 요청은 목록 위 [폐기 요청]이 여는 창에서 한다(omf-all-around#375). */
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

  /* ⚠ 창의 확인 버튼과 화면 버튼이 같은 문구다 — 창 «안»에서 집는다. */
  const dialog = await screen.findByRole('dialog');

  await user.click(within(dialog).getByRole('button', { name: t.confirm.submit }));
};

describe('W-04-10 제품 폐기 요청 — 화면', () => {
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
   * ⛔ **재시도가 폐기 전표를 «두 벌» 만들면 안 된다.**
   *
   * ⚠ **이 시험이 화면을 «눌러» 재현해야 한다.** 훅 시험은 얼린 본문 상수를 두 번 넘겨서
   * 화면이 매번 새로 만드는 경로를 지나지 않는다 — 실제로 그 틈에 결함이 있었다(시각이
   * 본문에 실려 멱등 지문이 매 클릭 달라졌다). 「키가 같다」가 아니라 **키를 이름으로 잡아
   * 견준다.**
   */
  it('상신이 실패한 뒤 다시 눌러도 전표를 두 벌 만들지 않는다', async () => {
    const creates: Request[] = [];
    const user = await openRequestDialog({
      onCreate: (r) => creates.push(r),
      submitStatus: 504,
    });

    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);

    await submitRequest(user);
    await waitFor(() => expect(creates).toHaveLength(1));

    await submitRequest(user);
    await waitFor(() => expect(creates).toHaveLength(2));

    const first = creates[0]?.headers.get('Idempotency-Key');

    expect(first).toBeTruthy();
    expect(creates[1]?.headers.get('Idempotency-Key')).toBe(first);
  });

  /**
   * ⛔ **서버가 칸 옆에 놓으라고 준 오류가 «어디에도» 안 보이면 안 된다.**
   *
   * `knownFields` 에 이름을 적으면 공통 훅이 그 오류를 인라인 몫으로 빼는데, 화면이 안 내면
   * **배너에서도 빠진다.** 저장소가 같은 함정을 문장으로 못박아 둔 자리다.
   */
  it('필드 범위 오류를 칸 옆에 낸다', async () => {
    const user = await openRequestDialog({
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

    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    await submitRequest(user);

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
    const user = await openRequestDialog({
      createStatus: 400,
      createError: {
        errors: [
          { scope: 'field', field: 'reason', code: 'INVALID', message: '사유가 너무 짧습니다' },
        ],
      },
    });

    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    await submitRequest(user);

    expect(await screen.findByText('사유가 너무 짧습니다')).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.request.reasonLabel), '더 적는다');

    await waitFor(() => expect(screen.queryByText('사유가 너무 짧습니다')).not.toBeInTheDocument());
  });

  /** ⛔ 칸이 없는 자리의 오류는 «배너»로 올라와야 한다 — 인라인 몫으로 빼면 사라진다. */
  it('칸이 없는 자리의 오류는 배너로 낸다', async () => {
    const user = await openRequestDialog({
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

    await user.click(await screen.findByRole('checkbox', { name: 'FG-0288 선택' }));
    await user.click(await screen.findByRole('checkbox', { name: t.issue.selfDisposal }));
    await pickReason(user);
    await submitRequest(user);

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
  it('처리 이력이 본문으로 선다', async () => {
    openScreen();

    expect(
      await screen.findByRole('heading', { name: titled(t.panes.history) }),
    ).toBeInTheDocument();
    /* 목록 위에 늘 서던 띠는 제목 옆 ⓘ 로 읽힌다(관리웹 정리 시안 A). */
    expect(screen.getByRole('button', { name: t.history.mixedNotice })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.approvalWhere })).toBeInTheDocument();
    expect(screen.queryByText(t.history.mixedNotice)).toBeNull();
  });

  /** 요청 창은 [폐기 요청]을 누를 때만 선다 — 열기 전에는 폐기 대상 목록이 없다. */
  it('창을 열기 전에는 폐기 대상 목록이 없다', async () => {
    openScreen();

    await screen.findByRole('heading', { name: titled(t.panes.history) });

    expect(
      screen.queryByRole('heading', { name: titled(t.panes.targets) }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.request.open })).toBeInTheDocument();
  });

  /* 고를 거래처가 없으면 거래처 칸을 빼고 자체 폐기만 둔다(사용자 지시 2026-12-02). */
  it('폐기 거래처가 없으면 거래처 칸 없이 자체 폐기가 켜져 고정되고 안내가 보인다', async () => {
    await openRequestDialog({ noPartners: true });

    const dialog = await screen.findByRole('dialog');
    const self = await within(dialog).findByRole('checkbox', { name: t.issue.selfDisposal });
    await waitFor(() => expect(self).toBeChecked());
    expect(self).toBeDisabled();
    expect(within(dialog).getByText(t.issue.noPartnerNote)).toBeVisible();
    await waitFor(() => expect(within(dialog).queryByLabelText(t.issue.partnerLabel)).toBeNull());
  });

  /** 재등록 창과 맞춰 확인 단추 옆 「확정하면 취소할 수 없습니다.」를 두지 않는다(사용자 지시 2026-12-02). */
  it('요청 창에 취소 불가 안내 줄을 두지 않는다', async () => {
    await openRequestDialog();

    const dialog = await screen.findByRole('dialog');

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
      within(screen.getByRole('dialog')).queryByRole('button', { name: t.issue.submit }),
    ).not.toBeInTheDocument();
  });

  /** ⛔ 승인·반려는 이 화면에 없다(J-10). 요청 창의 결재선 옆 ⓘ 안내는 걷었다(사용자 지시 2026-12-02). */
  it('승인·반려 버튼을 두지 않고, 요청 창에는 결재함 안내를 두지 않는다', async () => {
    await openRequestDialog();

    await screen.findByRole('heading', { name: titled(t.panes.targets) });

    expect(
      within(screen.getByRole('dialog')).queryByRole('button', { name: t.approvalWhere }),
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

    const dialog = await screen.findByRole('dialog');

    expect(
      within(dialog).getByRole('button', { name: t.targets.judgmentRequired }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(t.targets.judgmentRequired)).toBeNull();
  });
});

describe('W-04-10 — 「기타출고 처리」', () => {
  const openHistory = (over: StubOptions = {}) =>
    openScreen({ historyRows: [DETAIL.goodsIssue], ...over });

  /** ⛔ 고르지 않았으면 걸 대상이 없다 — 무엇을 골라야 하는지 말한다. */
  it('전표를 고르기 전에는 사유를 말하고 잠근다', async () => {
    openHistory();

    expect(await screen.findByText(t.issue.pickRow)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.issue.submit })).toBeDisabled();
  });

  /**
   * ⛔ **버튼이 실제로 요청을 보내야 한다.**
   *
   * ⚠ 한때 이 버튼에 `onClick` 이 없어 **눌러도 아무 일이 없었다.** 「열려 있다」만 단언하면
   * 그 공백을 덮는다 — **나가는 요청을 이름으로 잡는다.**
   */
  it('전표를 고르고 누르면 전기 요청이 나간다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    openHistory({ onPost: (r) => posts.push(r) });

    await user.click(await screen.findByRole('checkbox', { name: '행 선택' }));

    const button = screen.getByRole('button', { name: t.issue.submit });

    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    await waitFor(() => expect(posts).toHaveLength(1));

    const body = (await posts[0]?.json()) as Record<string, unknown>;

    /* 계약의 `PostRequest` 는 **두 값뿐**이다 — 더 실으면 서버가 모르는 필드가 나간다. */
    expect(Object.keys(body).sort()).toEqual(['businessDate', 'occurredAt']);
    /* ⛔ 잠금 토큰은 «상세»에서 온다 — 없으면 요청이 나가면 안 된다. */
    expect(posts[0]?.headers.get('If-Match')).toBe('W/"9"');
  });

  /**
   * ⛔ **전기 재시도가 «두 번째 전기»가 되면 안 된다.**
   *
   * 상신 쪽에서 겪은 것과 **같은 형태**다 — 누를 때마다 찍는 시각이 지문에 실리면 키가
   * 매번 새로 난다. 화면을 «눌러» 재현하고 키를 이름으로 잡아 견준다.
   */
  it('전기가 실패한 뒤 다시 눌러도 같은 멱등 키로 나간다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    openHistory({ onPost: (r) => posts.push(r), postStatus: 504 });

    await user.click(await screen.findByRole('checkbox', { name: '행 선택' }));

    const button = screen.getByRole('button', { name: t.issue.submit });

    await waitFor(() => expect(button).toBeEnabled());

    await user.click(button);
    await waitFor(() => expect(posts).toHaveLength(1));

    await user.click(button);
    await waitFor(() => expect(posts).toHaveLength(2));

    const first = posts[0]?.headers.get('Idempotency-Key');

    expect(first).toBeTruthy();
    expect(posts[1]?.headers.get('Idempotency-Key')).toBe(first);
  });

  /**
   * ⛔ **다른 전표의 전기가 앞 전표의 키를 물려받으면 안 된다.**
   *
   * 시각만 빼고 지문을 비우면 훅이 키를 그대로 붙든다 — 서버가 재생으로 접으면 **두 번째
   * 전표는 전기되지 않은 채 됐다고 보인다.** 식별자가 지문에 있어야 갈린다.
   */
  it('고른 전표를 바꾸면 멱등 키가 새로 난다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    const other = { ...DETAIL.goodsIssue, goodsIssueId: 4002, goodsIssueNo: 'GI-2026-000402' };
    openHistory({
      onPost: (r) => posts.push(r),
      postStatus: 504,
      historyRows: [DETAIL.goodsIssue, other],
    });

    const rows = await screen.findAllByRole('checkbox', { name: '행 선택' });
    const button = screen.getByRole('button', { name: t.issue.submit });

    await user.click(rows[0]!);
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await waitFor(() => expect(posts).toHaveLength(1));

    await user.click(rows[1]!);
    await waitFor(() => expect(posts).toHaveLength(1));
    await user.click(button);
    await waitFor(() => expect(posts).toHaveLength(2));

    expect(posts[1]?.headers.get('Idempotency-Key')).not.toBe(
      posts[0]?.headers.get('Idempotency-Key'),
    );
  });

  /**
   * ⛔ **상신하지 않은 전표를 전기할 수 없다.**
   *
   * 도달 경로가 실제로 있다 — 이 화면 자신의 「전표는 만들어졌는데 상신 실패」 갈래가 상신
   * 없는 초안을 이력에 남긴다. 막지 않으면 화면이 「상신하지 않은 전표입니다」를 띄운 바로
   * 그 자리에서 전기가 나간다.
   */
  it('상신하지 않은 전표는 사유를 말하고 잠근다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    openHistory({
      onPost: (r) => posts.push(r),
      historyRows: [{ ...DETAIL.goodsIssue, approvalRequestId: null }],
    });

    await user.click(await screen.findByRole('checkbox', { name: '행 선택' }));

    expect(await screen.findByText(t.issue.notSubmitted)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.issue.submit })).toBeDisabled();
    expect(posts).toHaveLength(0);
  });

  /** ⚠ 목록에 자재 폐기 전표가 섞여 온다 — 남의 화면 업무를 여기서 끝내지 않는다. */
  it('자재 폐기 전표는 사유를 말하고 잠근다', async () => {
    const user = userEvent.setup();
    openHistory({
      historyRows: [{ ...DETAIL.goodsIssue, sourceDocumentTypeCode: 'GOODS_RECEIPT' }],
    });

    await user.click(await screen.findByRole('checkbox', { name: '행 선택' }));

    expect(await screen.findByText(t.issue.notOurs)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.issue.submit })).toBeDisabled();
  });

  /**
   * ⛔ **승인 전이라는 판정을 화면이 흉내 내지 않는다**(J-8 · 통지 #674).
   *
   * 버튼은 열려 있고, 막는 것은 서버다. 그 문구를 배너로 낸다.
   */
  it('승인 전이면 서버의 400 을 배너로 낸다', async () => {
    const user = userEvent.setup();
    openHistory({ postStatus: 400 });

    await user.click(await screen.findByRole('checkbox', { name: '행 선택' }));

    const button = screen.getByRole('button', { name: t.issue.submit });

    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    expect(await screen.findByText('승인 전입니다')).toBeInTheDocument();
  });
});
