import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { RegistrationPanel } from './registration-panel';
import {
  PopRegistrationProvider,
  usePopRegistration,
  type PopRegistration,
} from '../../../patterns/pop-registration';
import { forgetTerminalToken } from '../../../patterns/pop-terminal-token';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../../test/api-harness';

const t = messages.workerAssignment.registration;

const tokenFor = (sub: number): string =>
  `header.${btoa(JSON.stringify({ sub, kind: 'terminal' })).replace(/=+$/, '')}.signature`;

const rejectingFetch = createStubFetch([
  {
    match: (request) => /\/mdm\/terminals\//.test(request.url),
    respond: () => jsonResponse({ message: '없다' }, { status: 401 }),
  },
]);

const openPanel = (fetch = rejectingFetch): { current: PopRegistration } => {
  const box = { current: null as PopRegistration | null };

  const Probe = () => {
    box.current = usePopRegistration();

    return null;
  };

  renderWithProviders(
    <PopRegistrationProvider>
      <Probe />
      <RegistrationPanel />
    </PopRegistrationProvider>,
    { fetch, session: null },
  );

  return box as { current: PopRegistration };
};

afterEach(() => {
  delete (globalThis as { pop?: unknown }).pop;
  forgetTerminalToken();
});

describe('RegistrationPanel — 스캔', () => {
  it('스캐너 속도로 들어온 토큰은 Enter 없이도 확인까지 간다', async () => {
    openPanel();
    const field = screen.getByLabelText(t.tokenLabel);
    const token = tokenFor(2003);

    for (let length = 1; length <= token.length; length += 1) {
      fireEvent.change(field, { target: { value: token.slice(0, length) } });
    }

    await waitFor(() => {
      expect(screen.getByText(t.failure.rejected)).toBeInTheDocument();
    });
  });
});

describe('RegistrationPanel — 판정이 누구 이야기인가', () => {
  it('보관돼 있던 토큰이 걸러지면 그 사실을 밝히고, 넣은 값을 탓하지 않는다', async () => {
    const registration = openPanel();

    await act(async () => {
      await registration.current.verify(tokenFor(2002), 'stored');
    });

    await waitFor(() => {
      expect(screen.getByText(t.storedFailure.rejected)).toBeInTheDocument();
    });
    expect(screen.queryByText(t.failure.rejected)).toBeNull();
  });

  it('POP 단말용이 아닌 토큰을 넣으면 재요청을 안내하고 칸을 비운다', async () => {
    const mobileFetch = createStubFetch([
      {
        match: (request) => /\/mdm\/terminals\/\d+(\?|$)/.test(request.url),
        respond: () =>
          jsonResponse({
            terminalId: 3003,
            terminalCode: 'PDA-3003',
            plantId: 10,
            terminalTypeCode: 'MOBILE',
          }),
      },
    ]);
    openPanel(mobileFetch);

    const field = screen.getByLabelText(t.tokenLabel);
    fireEvent.change(field, { target: { value: tokenFor(3003) } });
    fireEvent.click(screen.getByRole('button', { name: t.verify }));

    await waitFor(() => {
      expect(screen.getByText(t.failure.wrongType)).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(field).toHaveValue('');
    });
  });

  it('사람이 붙여넣은 값이 거절당하면 그 값의 말을 한다', async () => {
    const registration = openPanel();

    await act(async () => {
      await registration.current.verify(tokenFor(2002));
    });

    await waitFor(() => {
      expect(screen.getByText(t.failure.rejected)).toBeInTheDocument();
    });
    expect(screen.queryByText(t.storedFailure.rejected)).toBeNull();
  });

  it('서버에 닿지 못한 것은 보관이든 입력이든 같은 말로 남는다', async () => {
    const box = { current: null as PopRegistration | null };
    const Probe = () => {
      box.current = usePopRegistration();

      return null;
    };

    renderWithProviders(
      <PopRegistrationProvider>
        <Probe />
        <RegistrationPanel />
      </PopRegistrationProvider>,
      { fetch: () => Promise.reject(new TypeError('Failed to fetch')), session: null },
    );

    const registration = box as { current: PopRegistration };

    await act(async () => {
      await registration.current.verify(tokenFor(2002), 'stored');
    });

    await waitFor(() => {
      expect(screen.getByText(t.failure.unreachable)).toBeInTheDocument();
    });
  });
});

describe('RegistrationPanel — 등록 확인 단추 줄', () => {
  it('[재입력]과 [등록 적용]이 아래 작업 줄 한 줄에 서고, [재입력]은 입력으로 돌린다', async () => {
    const popFetch = createStubFetch([
      {
        match: (request) => /\/mdm\/terminals\/\d+(\?|$)/.test(request.url),
        respond: () =>
          jsonResponse({
            terminalId: 2004,
            terminalCode: 'POP-2004',
            plantId: 10,
            terminalTypeCode: 'POP',
          }),
      },
    ]);
    openPanel(popFetch);

    fireEvent.change(screen.getByLabelText(t.tokenLabel), { target: { value: tokenFor(2004) } });
    fireEvent.click(screen.getByRole('button', { name: t.verify }));

    const restart = await screen.findByRole('button', { name: t.restart });
    const row = restart.closest('.pu-actionbar');
    expect(t.restart).toBe('재입력');
    expect(row).not.toBeNull();
    expect(row?.closest('.wa-reg-card')).toBeNull();
    expect(
      [...(row?.querySelectorAll('button') ?? [])].map((button) => button.textContent),
    ).toEqual([t.restart, t.apply]);

    fireEvent.click(restart);
    await waitFor(() => {
      expect(screen.getByLabelText(t.tokenLabel)).toBeInTheDocument();
    });
  });
});

describe('RegistrationPanel — 안내와 확인 띠(omf-all-around#432)', () => {
  it('입력 안내가 스캐너로 QR 읽기와 [직접 입력] 붙여넣기 두 길을 말한다', () => {
    openPanel();

    const guide = screen.getByText(t.guide);
    expect(guide.textContent).toContain('QR');
    expect(guide.textContent).toContain(messages.popUniform.scan.manual);
    expect(guide.textContent).toContain(t.tokenLabel);
  });

  it('확인 띠에 창고 「이름 (코드)」가 보이고, 공정은 띠 폭 전체에 다 보인다', async () => {
    const processes = ['합성 사출', '합성 조립', '합성 포장', '합성 검사', '합성 출하'];
    const popFetch = createStubFetch([
      {
        match: (request) => /\/mdm\/terminals\/\d+\/processes(\?|$)/.test(request.url),
        respond: () =>
          jsonResponse({
            items: processes.map((processName, index) => ({ processId: index + 1, processName })),
          }),
      },
      {
        match: (request) => /\/mdm\/terminals\/\d+(\?|$)/.test(request.url),
        respond: () =>
          jsonResponse({
            terminalId: 2005,
            terminalCode: 'POP-2005',
            plantId: 10,
            terminalTypeCode: 'POP',
            warehouseId: 77,
          }),
      },
      {
        match: (request) => /\/mdm\/warehouses(\?|$)/.test(request.url),
        respond: () =>
          jsonResponse({
            items: [
              { warehouseId: 76, warehouseCode: 'SYN-W0', warehouseName: '다른 창고' },
              { warehouseId: 77, warehouseCode: 'SYN-W1', warehouseName: '합성 창고' },
            ],
            page: { page: 1, size: 20, total: 2 },
          }),
      },
    ]);
    openPanel(popFetch);

    fireEvent.change(screen.getByLabelText(t.tokenLabel), { target: { value: tokenFor(2005) } });
    fireEvent.click(screen.getByRole('button', { name: t.verify }));

    const band = await screen.findByRole('group', { name: t.confirmHeading });
    expect(band).toHaveTextContent(`${t.warehouse}합성 창고 (SYN-W1)`);
    const process = [...band.querySelectorAll('.kv')].find((kv) =>
      kv.textContent.startsWith(t.process),
    );
    expect(process).toHaveClass('wide');
    expect(process).toHaveTextContent(processes.join(', '));
  });

  it('창고를 받지 못해도 확인은 그대로 가고 「확인하지 못함」을 보인다', async () => {
    const popFetch = createStubFetch([
      {
        match: (request) => /\/mdm\/terminals\/\d+(\?|$)/.test(request.url),
        respond: () =>
          jsonResponse({
            terminalId: 2006,
            terminalCode: 'POP-2006',
            plantId: 10,
            terminalTypeCode: 'POP',
            warehouseId: 77,
          }),
      },
    ]);
    openPanel(popFetch);

    fireEvent.change(screen.getByLabelText(t.tokenLabel), { target: { value: tokenFor(2006) } });
    fireEvent.click(screen.getByRole('button', { name: t.verify }));

    const band = await screen.findByRole('group', { name: t.confirmHeading });
    expect(band).toHaveTextContent(`${t.warehouse}${t.processUnknown}`);
  });
});
