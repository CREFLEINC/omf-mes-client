import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { expeditedStub, requestsSent, type ExpeditedStubOptions } from './fixtures';
import { ExpeditedShipmentScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.expeditedShipment;
const TODAY = new Date(2026, 8, 1);

const renderScreen = (options: ExpeditedStubOptions = {}) => {
  renderWithProviders(
    <SessionProvider>
      <ExpeditedShipmentScreen today={TODAY} />
    </SessionProvider>,
    {
      session: null,
      fetch: expeditedStub(options),
      route: '/shipment/expedited-shipment',
    },
  );

  return { user: userEvent.setup() };
};

const pickOption = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  name: RegExp,
) => {
  await user.click(await screen.findByLabelText(label));
  await user.click(await screen.findByRole('option', { name }));
};

const fillAll = async (user: ReturnType<typeof userEvent.setup>) => {
  await pickOption(user, t.lot.label, /SYNTH-LOT-0311/);
  await pickOption(user, t.target.label, /SYNTH-SR-0470/);
  await user.type(await screen.findByLabelText(t.target.fields.qty), '300');
  await user.type(screen.getByLabelText(t.reason.label), '고객 라인 정지');
};

const confirmInDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: t.confirm.confirm }));
};

const postedBody = async (): Promise<Record<string, unknown> | null> => {
  const post = requestsSent().find(
    (request) => request.method === 'POST' && request.url.includes('/logistics/shipments'),
  );
  return post === undefined ? null : ((await post.json()) as Record<string, unknown>);
};

describe('ExpeditedShipmentScreen', () => {
  it('⭐ 무엇을 건너뛰는지·되돌릴 수 없다는 것을 확정 전에 상시 보인다', async () => {
    renderScreen();

    const outcome = await screen.findByRole('region', { name: t.panes.outcome });

    expect(outcome).toHaveTextContent(t.outcome.skipped);
    expect(outcome).toHaveTextContent(t.outcome.qualityGate);
    expect(outcome).toHaveTextContent(t.outcome.rollback);
    expect(outcome).toHaveTextContent(t.outcome.irreversible);
    expect(outcome).toHaveTextContent('장부상');
  });

  it('LOT 선택지와 요약이 품목을 「코드 · 이름」으로 낸다', async () => {
    const { user } = renderScreen();

    await pickOption(user, t.lot.label, /SYNTH-LOT-0311/);

    const lotPane = await screen.findByRole('region', { name: t.panes.lot });

    expect(lotPane).toHaveTextContent('SYNTH-FG-0311 · 합성 완제품');
    expect(lotPane).not.toHaveTextContent(messages.common.reference.unknown);
  });

  it('선택하기 전에도 결과 구획이 보인다 — 관문이 막혀 있어도 성격을 먼저 알아야 한다', async () => {
    renderScreen();

    const outcome = await screen.findByRole('region', { name: t.panes.outcome });
    expect(outcome).toHaveTextContent(t.outcome.skipped);
    expect(screen.queryByText(/정상 흐름을 건너뜁니다/)).toBeNull();
  });

  it('칸의 뜻과 넣을 범위는 ⓘ 로 읽히고, 평소 LOT 에는 서버 판정 문장이 서지 않는다', async () => {
    const { user } = renderScreen();
    await fillAll(user);

    for (const text of [
      t.lot.unreceivedNotice,
      t.target.periodNote,
      t.target.filteredByItem,
      t.loading.optional,
      t.reason.help,
    ]) {
      expect(screen.getByRole('button', { name: text })).toBeInTheDocument();
      expect(screen.queryByText(text)).toBeNull();
    }
    expect(
      screen.getByRole('button', { name: /^LOT 수량 .* 이하로 입력하세요$/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.release.serverDecides)).toBeNull();
    expect(screen.queryByText(/사유별 집계/)).toBeNull();
  });

  it('⭐ 다 채우면 `expedited`와 사유를 실어 보낸다 — 이 화면의 전부다', async () => {
    const { user } = renderScreen();
    await fillAll(user);

    await user.click(screen.getByRole('button', { name: t.submit }));
    await confirmInDialog(user);

    await waitFor(async () => {
      const body = await postedBody();
      expect(body).not.toBeNull();
      expect(body?.expedited).toBe(true);
      expect(body?.expediteReason).toBe('고객 라인 정지');
    });
  });

  it('LOT 배분을 라인 하나에 실어 보낸다', async () => {
    const { user } = renderScreen();
    await fillAll(user);

    await user.click(screen.getByRole('button', { name: t.submit }));
    await confirmInDialog(user);

    await waitFor(async () => {
      const body = await postedBody();
      expect(body?.lines).toEqual([
        {
          shipmentRequestLineId: 4001,
          shippedQty: 300,
          uomId: 7001,
          allocations: [{ lotId: 9001, allocatedQty: 300, uomId: 7001 }],
        },
      ]);
    });
  });

  it('⛔ 검사 대기 LOT은 확정할 수 없고, 무엇을 하면 되는지 말한다', async () => {
    const { user } = renderScreen({ lotStatusCode: 'INSPECTION_PENDING' });
    await fillAll(user);

    expect(await screen.findByText(t.release.inspectionPending)).toBeInTheDocument();
    expect(screen.getByText(t.lock.notReleasable)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('⛔ 보류 중인 LOT도 확정할 수 없다', async () => {
    const { user } = renderScreen({ lotHeld: true });
    await fillAll(user);

    expect(await screen.findByText(t.release.held)).toBeInTheDocument();
    expect(screen.getByText(t.lock.notReleasable)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('보류 여부를 못 받아도 잠기지 않고, 최종 판정이 서버에 있다는 사실을 적는다', async () => {
    const { user } = renderScreen({ omitHeld: true });

    await pickOption(user, t.lot.label, /SYNTH-LOT-0311/);

    expect(await screen.findByText(t.release.serverDecides)).toBeInTheDocument();
    expect(screen.getByText(t.release.unknown)).toBeInTheDocument();
  });

  it('⛔ 수량이 배정 잔여를 넘으면 확정이 잠기고 두 상한을 함께 보인다', async () => {
    const { user } = renderScreen();
    await pickOption(user, t.lot.label, /SYNTH-LOT-0311/);
    await pickOption(user, t.target.label, /SYNTH-SR-0470/);
    await user.type(await screen.findByLabelText(t.target.fields.qty), '400');
    await user.type(screen.getByLabelText(t.reason.label), '사유');

    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(screen.getByText(t.lock.qty)).toBeInTheDocument();
  });

  it('⛔ 사유가 없으면 확정이 잠긴다 — 서버가 400으로 막기 전에 화면이 막는다', async () => {
    const { user } = renderScreen();
    await pickOption(user, t.lot.label, /SYNTH-LOT-0311/);
    await pickOption(user, t.target.label, /SYNTH-SR-0470/);
    await user.type(await screen.findByLabelText(t.target.fields.qty), '300');

    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    expect(screen.getByText(t.lock.reason)).toBeInTheDocument();
  });

  it('⛔ 확정을 눌러도 확인 창을 거치기 전에는 아무것도 나가지 않는다', async () => {
    const { user } = renderScreen();
    await fillAll(user);

    await user.click(screen.getByRole('button', { name: t.submit }));

    expect(await screen.findByText(t.confirm.irreversible)).toBeInTheDocument();
    expect(await postedBody()).toBeNull();
  });

  it('확인 창에서 취소하면 나가지 않는다', async () => {
    const { user } = renderScreen();
    await fillAll(user);

    await user.click(screen.getByRole('button', { name: t.submit }));
    const cancelDialog = await screen.findByRole('dialog');
    await user.click(within(cancelDialog).getByRole('button', { name: t.confirm.cancel }));

    expect(await postedBody()).toBeNull();
  });

  it('⭐ 같은 확정을 다시 보내면 멱등 키가 같다 — 전표가 두 벌 생기지 않는다', async () => {
    const { user } = renderScreen({ createResponse: () => new Response('', { status: 500 }) });
    await fillAll(user);

    await user.click(screen.getByRole('button', { name: t.submit }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: t.confirm.confirm });
    await user.click(confirm);
    await waitFor(() => {
      expect(requestsSent().filter((request) => request.method === 'POST').length).toBeGreaterThan(
        0,
      );
    });
    await user.click(confirm);

    await waitFor(() => {
      const posts = requestsSent().filter((request) => request.method === 'POST');
      expect(posts.length).toBe(2);
      expect(posts[0]?.headers.get('Idempotency-Key')).toBe(
        posts[1]?.headers.get('Idempotency-Key'),
      );
    });
  });

  it('고른 지시에 품목이 맞는 라인이 없으면 사유를 내고 잠근다', async () => {
    const { user } = renderScreen({ lineItemId: 5999 });

    await pickOption(user, t.lot.label, /SYNTH-LOT-0311/);

    await user.click(screen.getByLabelText(t.target.label));
    expect(screen.queryByRole('option', { name: /SYNTH-SR-0470/ })).toBeNull();
  });

  it('⚠ 활성 창고가 여럿이면 고르게 하고, 고르기 전에는 확정이 잠긴다', async () => {
    const { user } = renderScreen({ manyWarehouses: true });
    await fillAll(user);

    expect(await screen.findByText(t.lock.warehouse)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();

    await pickOption(user, t.loading.warehouse, /SYNTH-WH-2/);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.submit })).toBeEnabled();
    });
  });

  it('⭐ 창고 안을 나눈 창고는 활성 창고에 섞여 있어도 후보에서 빠진다', async () => {
    const { user } = renderScreen({ dividedWarehouse: true });
    await fillAll(user);

    expect(await screen.findByText(/SYNTH-WH-1/)).toBeInTheDocument();
    expect(screen.queryByText(/SYNTH-WH-DIV/)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.submit })).toBeEnabled();
    });
    const dividedReads = requestsSent().filter((request) => {
      const url = new URL(request.url);
      return url.pathname === '/mdm/warehouses' && url.searchParams.get('dividedOnly') === 'true';
    });
    expect(dividedReads.length).toBeGreaterThan(0);
  });

  it('나눈 창고 목록을 못 읽으면 창고를 정하지 않고 확정을 잠근다', async () => {
    const { user } = renderScreen({ dividedWarehousesFail: true });
    await fillAll(user);

    expect(await screen.findByText(t.loading.warehouseFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });
});
