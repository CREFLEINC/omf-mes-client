import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import type { SelectedLotSnapshot } from './candidate-model';
import { AffectedProductionLotsSection, MaterialDefectPane } from './material-defect-pane';

/** W-03-03 자재 불량 기록 + 영향 생산 LOT(omf-all-around#108). */

const t = messages.materialDefect;

const LOT: SelectedLotSnapshot = {
  lotId: 8101,
  lotNo: 'MLOT-8101',
  itemId: 3001,
  versionNo: 4,
  uomId: 1,
  lotStatusCode: 'NORMAL',
};

/** 쓰기 응답 — 보통 · LOT 거절 · 처음 한 번 5xx(8102 만) · 8102 는 끝내 응답 없음. */
type PostMode = 'ok' | 'reject' | 'fail-8102-once' | 'hang-8102';

const SelectionHarness = ({ initial }: { initial: SelectedLotSnapshot[] }) => {
  const [selection, setSelection] = useState(initial);
  return (
    <>
      <button type="button" onClick={() => setSelection((current) => current.slice(0, -1))}>
        마지막 선택 풀기
      </button>
      <MaterialDefectPane selection={selection} isLocked={false} />
      <AffectedProductionLotsSection selection={selection} />
    </>
  );
};

const renderPane = (
  selection: SelectedLotSnapshot[],
  detailUomId: number | null = 7,
  rejectLot = false,
  postMode: PostMode = rejectLot ? 'reject' : 'ok',
) => {
  const writes: Request[] = [];
  let failed8102 = false;
  const stubFetch: StubFetch = async (request) => {
    const path = new URL(request.url).pathname;

    if (path === '/quality/defect-codes') {
      return jsonResponse({
        items: [
          { defectCodeId: 11, defectCode: 'D-SCR', defectName: '긁힘', parentDefectCodeId: null },
        ],
        page: { page: 1, size: 200, total: 1 },
      });
    }
    if (path === '/trace/lots/8101/affected-production-lots') {
      return jsonResponse({
        basis: 'WORK_ORDER_ESTIMATE',
        workOrders: [{ workOrderId: 41, workOrderNo: 'WO-41' }],
        items: [
          {
            lotId: 90,
            lotNo: 'PLOT-90',
            itemId: 7,
            statusCode: 'INSPECTION_PENDING',
            workOrderId: 41,
            workOrderNo: 'WO-41',
          },
        ],
      });
    }
    /* 목록에 단위가 없는 LOT 은 LOT 상세의 단위를 쓴다(사용자 2026-11-02). */
    if (path === '/trace/lots/8101') {
      return jsonResponse({
        lot: {
          lotId: 8101,
          lotNo: 'MLOT-8101',
          itemId: 3001,
          lotTypeCode: 'PRODUCTION',
          statusCode: 'NORMAL',
          initialQty: 50,
          uomId: detailUomId,
          sourceTypeCode: 'WORK_ORDER',
          sourceId: 41,
        },
      });
    }
    if (path === '/mdm/code-values') {
      return jsonResponse({
        items: [
          { codeValueId: 22, code: 'INSPECTION_PENDING', codeName: '검사 대기', isActive: true },
        ],
        page: { page: 1, size: 100, total: 1 },
      });
    }
    if (request.method === 'POST' && path === '/quality/defect-records' && postMode !== 'ok') {
      const body = (await request.clone().json()) as { lotId: number };
      if (postMode === 'hang-8102' && body.lotId === 8102) {
        writes.push(request.clone());
        return new Promise<Response>(() => undefined);
      }
      if (postMode === 'fail-8102-once' && body.lotId === 8102 && !failed8102) {
        failed8102 = true;
        writes.push(request.clone());
        return jsonResponse({ message: 'synthetic' }, { status: 503 });
      }
    }
    if (request.method === 'POST' && path === '/quality/defect-records' && postMode === 'reject') {
      writes.push(request.clone());
      return jsonResponse(
        {
          errors: [
            {
              scope: 'field',
              field: 'lotId',
              code: 'INVALID',
              message: '투입 기록이 없는 LOT 입니다.',
            },
          ],
        },
        { status: 400 },
      );
    }
    if (request.method === 'POST' && path === '/quality/defect-records') {
      writes.push(request.clone());
      return jsonResponse({ defectRecordId: 1 }, { status: 201 });
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  renderWithProviders(<SelectionHarness initial={selection} />, { fetch: stubFetch });

  return { writes };
};

type User = ReturnType<typeof userEvent.setup>;

/** LOT 줄에 유형 · 수량(· 내용)을 넣는다 — 팝업 없이 표 줄에서 바로(사용자 결정 2026-12-08 안 B). */
const fillRow = async (
  user: User,
  qty: string,
  lotNo = 'MLOT-8101',
  description?: string,
): Promise<void> => {
  const code = await screen.findByRole('combobox', { name: `${lotNo} 불량 유형` });
  await waitFor(() => expect(code).toBeEnabled());
  await user.click(code);
  await user.click(await screen.findByRole('option', { name: 'D-SCR · 긁힘' }));
  await user.type(screen.getByRole('textbox', { name: `${lotNo} 불량 수량` }), qty);
  if (description !== undefined)
    await user.type(screen.getByRole('textbox', { name: `${lotNo} 불량 내용` }), description);
};

/** 바닥 [불량 등록] → 확인 화면의 [불량 등록]. */
const confirmDefect = async (user: User, count = 1): Promise<void> => {
  const submit = screen.getByRole('button', { name: '불량 등록' });
  await waitFor(() => expect(submit).toBeEnabled());
  await user.click(submit);
  const confirm = await screen.findByRole('dialog', {
    name: `불량 내역 ${String(count)}건을 등록하시겠습니까?`,
  });
  await user.click(within(confirm).getByRole('button', { name: '불량 등록' }));
};

describe('MaterialDefectPane (W-03-03)', () => {
  it('고른 LOT 마다 표에 한 줄씩 서고, 줄마다 유형 · 수량 · 내용 칸이 있다', async () => {
    renderPane([LOT, { ...LOT, lotId: 8102, lotNo: 'MLOT-8102' }]);

    for (const lotNo of ['MLOT-8101', 'MLOT-8102']) {
      expect(await screen.findByRole('combobox', { name: `${lotNo} 불량 유형` })).toBeVisible();
      expect(screen.getByRole('textbox', { name: `${lotNo} 불량 수량` })).toBeVisible();
      expect(screen.getByRole('textbox', { name: `${lotNo} 불량 내용` })).toBeVisible();
    }
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('영향 생산 LOT 을 작업지시 기준 추정이라고 밝히며 보인다', async () => {
    renderPane([LOT]);

    expect(await screen.findByText('PLOT-90')).toBeInTheDocument();
    expect(screen.getByText('WO-41')).toBeInTheDocument();
    expect(
      screen.getByText('작업지시 기준으로 조회한 LOT이며, 실제 자재 투입 내역과 다를 수 있습니다.'),
    ).toBeInTheDocument();
  });

  /* 담당자 검증 #108 ② — 상태는 코드값이 아니라 이름이다. */
  it('영향 생산 LOT 의 상태를 공통코드 이름으로 보인다', async () => {
    renderPane([LOT]);

    expect(await screen.findByText('검사 대기')).toBeInTheDocument();
    expect(screen.queryByText('INSPECTION_PENDING')).not.toBeInTheDocument();
  });

  it('불량 유형을 고르면(상세가 없으면) 바로 그 줄 수량 칸으로 옮겨 간다', async () => {
    const user = userEvent.setup();
    renderPane([LOT]);

    const code = await screen.findByRole('combobox', { name: 'MLOT-8101 불량 유형' });
    await waitFor(() => expect(code).toBeEnabled());
    await user.click(code);
    await user.click(await screen.findByRole('option', { name: 'D-SCR · 긁힘' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'MLOT-8101 불량 수량' })).toHaveFocus(),
    );
  });

  it('입력이 없으면 [불량 등록]이 잠기고, 확인 화면의 [수정]으로는 등록하지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane([LOT]);
    expect(await screen.findByRole('button', { name: '불량 등록' })).toBeDisabled();
    await fillRow(user, '2');
    const submit = screen.getByRole('button', { name: '불량 등록' });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    const confirm = await screen.findByRole('dialog', {
      name: '불량 내역 1건을 등록하시겠습니까?',
    });
    expect(within(confirm).getByText('MLOT-8101')).toBeVisible();
    expect(within(confirm).getByText('D-SCR · 긁힘')).toBeVisible();
    await user.click(within(confirm).getByRole('button', { name: '수정' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('textbox', { name: 'MLOT-8101 불량 수량' })).toHaveValue('2');
    expect(writes).toHaveLength(0);
  });

  it('유형만 고르고 수량을 비우면 그 LOT 과 까닭을 단추 힌트로 알리고 잠근다', async () => {
    const user = userEvent.setup();
    renderPane([LOT]);
    const code = await screen.findByRole('combobox', { name: 'MLOT-8101 불량 유형' });
    await waitFor(() => expect(code).toBeEnabled());
    await user.click(code);
    await user.click(await screen.findByRole('option', { name: 'D-SCR · 긁힘' }));

    const submit = screen.getByRole('button', { name: '불량 등록' });
    expect(submit).toBeDisabled();
    expect(submit.getAttribute('title')).toMatch(/^MLOT-8101 · /);
  });

  it('목록에 단위가 없으면 LOT 상세의 단위로 불량을 기록한다', async () => {
    const user = userEvent.setup();
    const { uomId: _omit, ...withoutUom } = LOT;
    const { writes } = renderPane([withoutUom]);
    await fillRow(user, '2');
    await confirmDefect(user);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await writes[0]?.json()).toMatchObject({ lotId: 8101, uomId: 7, defectQty: 2 });
  });

  it('LOT 상세에도 단위가 없으면 단추 힌트에 막힌 까닭을 보이고 등록하지 않는다', async () => {
    const user = userEvent.setup();
    const { uomId: _omit, ...withoutUom } = LOT;
    renderPane([withoutUom], null);
    await fillRow(user, '2');

    const submit = screen.getByRole('button', { name: '불량 등록' });
    await waitFor(() => expect(submit.getAttribute('title')).toBe(`MLOT-8101 · ${t.blocked.uom}`));
    expect(submit).toBeDisabled();
  });

  it('자재 불량을 계정 세션으로 기록한다 — 사번 헤더를 싣지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane([LOT]);
    await fillRow(user, '2');
    await confirmDefect(user);

    await waitFor(() => expect(writes).toHaveLength(1));
    const [record] = writes;
    expect(record?.headers.get('X-Worker-No')).toBeNull();
    expect(await record?.json()).toMatchObject({
      sourceCode: 'MATERIAL',
      lotId: LOT.lotId,
      defectCodeId: 11,
      defectQty: 2,
      uomId: 1,
    });
  });

  /* 담당자 결정(#108) — 같은 불량이 거듭 기록되지 않게 성공하면 줄을 비우고 등록 건수를 남긴다. */
  it('기록이 성공하면 줄을 비우고 「등록 완료 · 1건」을 보인다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane([LOT]);
    await fillRow(user, '5', 'MLOT-8101', '찍힘');
    await confirmDefect(user);

    await waitFor(() => expect(screen.getByText('등록 완료 · 1건')).toBeVisible());
    expect(screen.getByRole('textbox', { name: 'MLOT-8101 불량 수량' })).toHaveValue('');
    expect(await screen.findByText('등록되었습니다.')).toBeInTheDocument();
    expect(await writes[0]?.clone().json()).toMatchObject({ defectDescription: '찍힘' });
    expect(writes).toHaveLength(1);
    expect(screen.getByRole('button', { name: '불량 등록' })).toBeDisabled();
  });

  it('여러 LOT — 바닥 [불량 등록] 한 번으로 입력한 줄을 모두 등록한다', async () => {
    const user = userEvent.setup();
    const second = { ...LOT, lotId: 8102, lotNo: 'MLOT-8102' };
    const { writes } = renderPane([LOT, second]);

    await fillRow(user, '2', 'MLOT-8101');
    await fillRow(user, '3', 'MLOT-8102');
    expect(writes).toHaveLength(0);
    await confirmDefect(user, 2);

    await waitFor(() => expect(writes).toHaveLength(2));
    const bodies = await Promise.all(writes.map((request) => request.json()));
    expect(bodies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lotId: 8101, defectQty: 2 }),
        expect.objectContaining({ lotId: 8102, defectQty: 3 }),
      ]),
    );
    await waitFor(() => expect(screen.getAllByText('등록 완료 · 1건')).toHaveLength(2));
    /* 묶음이 끝나면 오른쪽 아래 알림 한 번(사용자 2026-11-02). */
    expect(await screen.findAllByText('등록되었습니다.')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '불량 등록' })).toBeDisabled();
  });

  it('빈 줄은 보내지 않고, 확인 화면에 등록하지 않는 LOT 수를 알린다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane([LOT, { ...LOT, lotId: 8102, lotNo: 'MLOT-8102' }]);
    await fillRow(user, '2', 'MLOT-8102');
    const submit = screen.getByRole('button', { name: '불량 등록' });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    const confirm = await screen.findByRole('dialog', {
      name: '불량 내역 1건을 등록하시겠습니까?',
    });
    expect(within(confirm).getByText('MLOT-8102')).toBeVisible();
    expect(within(confirm).queryByText('MLOT-8101')).toBeNull();
    await user.click(within(confirm).getByRole('button', { name: '불량 등록' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await writes[0]?.json()).toMatchObject({ lotId: 8102 });
  });

  it('서버가 LOT 을 짚어 거절하면 그 까닭을 보이고 등록 완료로 바꾸지 않는다', async () => {
    const user = userEvent.setup();
    renderPane([LOT], 7, true);
    await fillRow(user, '1');
    await confirmDefect(user);

    expect(await screen.findByText(/투입 기록이 없는 LOT 입니다\./)).toBeVisible();
    expect(screen.queryByText('등록 완료 · 1건')).toBeNull();
    expect(screen.queryByText('등록되었습니다.')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'MLOT-8101 불량 수량' })).toHaveValue('1');
  });

  it('여러 LOT 중 실패한 LOT 만 남고, 다시 누르면 그 LOT 만 같은 내용 · 같은 멱등 키로 보낸다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane(
      [LOT, { ...LOT, lotId: 8102, lotNo: 'MLOT-8102' }],
      7,
      false,
      'fail-8102-once',
    );
    await fillRow(user, '2', 'MLOT-8101');
    await fillRow(user, '3', 'MLOT-8102');
    await confirmDefect(user, 2);

    await waitFor(() => expect(screen.getByText('등록 완료 · 1건')).toBeVisible());
    expect(screen.getByRole('textbox', { name: 'MLOT-8102 불량 수량' })).toHaveValue('3');
    await confirmDefect(user, 1);

    await waitFor(() => expect(screen.getAllByText('등록 완료 · 1건')).toHaveLength(2));
    const tries = writes.filter((request) => request.url.includes('defect-records'));
    const bodies = await Promise.all(tries.map((request) => request.clone().json()));
    const for8102 = tries.filter((_, index) => (bodies[index] as { lotId: number }).lotId === 8102);
    expect(for8102).toHaveLength(2);
    expect(for8102[0]?.headers.get('Idempotency-Key')).toBe(
      for8102[1]?.headers.get('Idempotency-Key'),
    );
    const sent8102 = bodies.filter((body) => (body as { lotId: number }).lotId === 8102);
    expect(sent8102[0]).toEqual(sent8102[1]);
  });

  it('보내는 도중 그 LOT 선택을 풀어도 불량 구획이 잠긴 채로 남지 않는다', async () => {
    const user = userEvent.setup();
    renderPane([LOT, { ...LOT, lotId: 8102, lotNo: 'MLOT-8102' }], 7, false, 'hang-8102');
    await fillRow(user, '2', 'MLOT-8101');
    await fillRow(user, '3', 'MLOT-8102');
    await confirmDefect(user, 2);
    await waitFor(() => expect(screen.getByText('등록 완료 · 1건')).toBeVisible());

    await user.click(screen.getByRole('button', { name: '마지막 선택 풀기' }));
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'MLOT-8101 불량 유형' })).toBeEnabled(),
    );
  });
});
