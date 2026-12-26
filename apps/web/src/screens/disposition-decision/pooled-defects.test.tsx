import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { DispositionBox } from './disposition-box';
import {
  conflictResponseFixture,
  dispositionStub,
  lotFixture,
  requestsSent,
  saveAndConfirm,
} from './fixtures';

const t = messages.dispositionDecision;

const removed = (seq: number, qty: number, lotId = 8100 + seq) => ({
  inspectionResultId: 6100 + seq,
  lotId,
  lotNo: `SAMPLE-PL-${String(lotId)}`,
  qty,
  inspectedAt: '2026-12-26T03:00:00Z',
  defects: [{ defectCodeId: 11, defectCode: 'SCR', defectName: '긁힘', defectQty: qty + 1 }],
});

type Removed = ReturnType<typeof removed>;

const pooled = (
  removedFrom: Removed[],
  responses: { saveResponse?: () => Response; concessionResponse?: () => Response } = {},
): StubFetch =>
  dispositionStub({
    lots: [
      lotFixture({
        lotNo: 'SAMPLE-PL-8101-S1',
        affectedQty: removedFrom.reduce((sum, each) => sum + each.qty, 0),
      }),
    ],
    nonconformance: { removedFrom },
    concessions: [],
    ...responses,
  });

const renderBox = (fetch: StubFetch) => {
  renderWithProviders(<DispositionBox nonconformanceId={41} />, { fetch });
  return userEvent.setup();
};

const scrap = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('radio', { name: t.values.dispositionType.SCRAP }));
};

const decisionBodies = async (): Promise<unknown[]> =>
  Promise.all(
    requestsSent()
      .filter((request) => request.method === 'POST')
      .map((request) => request.clone().json() as Promise<unknown>),
  );

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

describe('여러 LOT 에서 모은 불량의 처분', () => {
  it('불량이 나온 LOT 별 수량을 보이고, 처분이 모인 수량 전부에 적용된다고 알린다', async () => {
    const user = renderBox(pooled([removed(1, 2), removed(2, 4), removed(3, 1, 8101)]));

    const section = within(await screen.findByRole('region', { name: t.removedFrom.title }));
    const rows = section.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('SAMPLE-PL-8102');
    expect(rows[1]).toHaveTextContent('4 EA');
    expect(rows[1]).toHaveTextContent('긁힘 5');
    expect(section.getByText(t.removedFrom.lotCount(2))).toBeInTheDocument();

    await scrap(user);
    expect(
      screen.getByText(t.form.pooledEffect(2, '7 EA', t.values.dispositionType.SCRAP)),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.form.reasonLabel), '합성 사유');
    await user.click(screen.getByRole('button', { name: t.actions.save }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(t.removedFrom.title)).toBeInTheDocument();
    expect(dialog.getByText(t.removedFrom.lotCount(2))).toBeInTheDocument();
  });

  it.each([
    ['서버가 새 칸을 주지 않으면', undefined],
    ['LOT 하나에서만 나온 불량이면', [removed(1, 2)]],
  ])('%s 처분 안내가 지금과 같다', async (_name, removedFrom) => {
    const user = renderBox(removedFrom === undefined ? dispositionStub() : pooled(removedFrom));

    await scrap(user);

    expect(
      screen.getByText(t.form.wholeEffect(1, t.values.dispositionType.SCRAP)),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('region', { name: t.removedFrom.title })).toHaveLength(
      removedFrom === undefined ? 0 : 1,
    );
  });

  it.each([
    ['폐기', 'saveResponse', { dispositionTypeCode: 'SCRAP', decisionQty: 6 }],
    ['특채', 'concessionResponse', { nonconformanceId: 41, approvedQty: 6 }],
  ] as const)(
    '%s 저장 중 POP 이 불량을 더하면 다시 불러와 늘어난 수량으로 저장한다',
    async (typeLabel, responseKey, expected) => {
      let server: StubFetch;
      server = pooled([removed(1, 2)], {
        [responseKey]: () => {
          server = pooled([removed(1, 2), removed(2, 4)]);
          return jsonResponse(
            conflictResponseFixture({ code: 'VERSION_CONFLICT', conflictCause: 'user' }),
            { status: 409 },
          );
        },
      });
      const user = renderBox((request) => server(request));

      await user.click(await screen.findByRole('radio', { name: typeLabel }));
      await user.type(screen.getByLabelText(t.form.reasonLabel), '합성 사유');
      await saveAndConfirm(user);
      await user.click(await screen.findByRole('button', { name: messages.conflict.reloadAction }));

      expect(
        await screen.findByText(t.form.pooledEffect(2, '6 EA', typeLabel)),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: messages.conflict.reloadAction })).toBeNull();
      await saveAndConfirm(user);
      await waitFor(async () =>
        expect((await decisionBodies()).at(-1)).toEqual(expect.objectContaining(expected)),
      );
    },
  );

  it.each([
    ['다시 불러와야 풀리는 충돌', 'VERSION_CONFLICT'],
    ['이미 끝난 부적합', 'INVALID_STATE'],
  ])('%s 이면 안내가 보이게 화면을 한 번만 옮긴다', async (_name, code) => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.querySelector('[role="alert"]') !== null);
    };
    const server = pooled([removed(1, 2)], {
      saveResponse: () =>
        jsonResponse(conflictResponseFixture({ code, conflictCause: 'user' }), { status: 409 }),
    });
    const user = renderBox(server);

    await scrap(user);
    await user.type(screen.getByLabelText(t.form.reasonLabel), '합성 사유');
    expect(scrolled).not.toHaveBeenCalled();
    await saveAndConfirm(user);
    await screen.findByRole('alert');
    await user.type(screen.getByLabelText(t.form.reasonLabel), ' 덧붙임');

    expect(scrolled.mock.calls).toEqual([[true]]);
  });
});
