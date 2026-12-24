import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  TOOL_CODE,
  conversionOnPolicies,
  makeTool,
  moldListResponse,
  unresolvedPolicies,
} from './fixtures';
import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { ToolUsageScreen } from './screen';
import type { Mold } from './types';

const t = messages.toolUsage;

const ENTRY_ROUTE = '/pop/tool-usage?workOrderId=1001&workerNo=3391';

const pathOf = (request: Request): string => new URL(request.url).pathname;
const policyCodeOf = (request: Request): string =>
  new URL(request.url).searchParams.get('policyCode') ?? '';

interface Options {
  tools?: Mold[];
  conversionReady?: boolean;
  writes?: Request[];
  saveStatus?: number;
  saveErrorBody?: unknown;
  failFirstSave?: boolean;
}

const routes = (options: Options): StubRoute[] => {
  let saveCount = 0;

  return [
    {
      match: (request) => request.method === 'GET' && pathOf(request) === '/mdm/molds',
      respond: () => jsonResponse(moldListResponse(options.tools ?? [makeTool()])),
    },
    {
      match: (request) => pathOf(request) === '/app/operation-policies/effective',
      respond: (request) => {
        const policies =
          options.conversionReady === true ? conversionOnPolicies : unresolvedPolicies;

        return jsonResponse(
          policyCodeOf(request) === 'SHOT_CONVERSION_ENABLED' ? policies.enabled : policies.ratio,
        );
      },
    },
    {
      match: (request) =>
        request.method === 'POST' && pathOf(request) === '/maintenance/tool-usages',
      respond: (request) => {
        options.writes?.push(request.clone());
        saveCount += 1;

        if (options.failFirstSave === true && saveCount === 1) {
          return jsonResponse({ message: '일시적인 오류' }, { status: 500 });
        }

        if (options.saveStatus !== undefined && options.saveStatus !== 201) {
          return jsonResponse(options.saveErrorBody ?? { message: '거부' }, {
            status: options.saveStatus,
          });
        }

        return jsonResponse(
          {
            toolUsageId: 1,
            moldId: 1001,
            workOrderId: 1001,
            shotCount: 1250,
            collectionMethodCode: 'DIRECT',
            occurredAt: '2026-09-01T09:40:00+09:00',
            recordedByWorkerNo: '3391',
            cumulativeShotCount: 413550,
          },
          { status: 201 },
        );
      },
    },
  ];
};

const setOnline = (value: boolean): void => {
  Object.defineProperty(window.navigator, 'onLine', { value, configurable: true });
};

afterEach(() => {
  setOnline(true);
});

const renderScreen = (options: Options = {}, route: string = ENTRY_ROUTE) =>
  renderWithProviders(
    <>
      <ToolUsageScreen />
      <PuToastHost />
    </>,
    { fetch: createStubFetch(routes(options)), route },
  );

const scanTool = async (user: ReturnType<typeof userEvent.setup>, code = TOOL_CODE) => {
  await user.type(screen.getByLabelText(t.scan.inputLabel), `${code}{Enter}`);
};

const confirmShot = async (user: ReturnType<typeof userEvent.setup>) => {
  const confirm = await screen.findByRole('button', { name: t.actions.confirm });
  if (!(confirm as HTMLButtonElement).disabled) await user.click(confirm);
};

describe('ToolUsageScreen — 저장', () => {
  it('증분만 보낸다 — 누계를 계산해 보내지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    renderScreen({ writes });

    await scanTool(user);
    await user.type(await screen.findByLabelText(t.shot.inputLabel), '1250');
    await confirmShot(user);
    await user.click(screen.getByRole('button', { name: t.actions.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const body = (await writes[0]?.json()) as Record<string, unknown>;

    expect(body.shotCount).toBe(1250);
    expect(body.moldId).toBe(1001);
    expect(body.workOrderId).toBe(1001);
    expect(body.collectionMethodCode).toBe('DIRECT');
    expect(body).not.toHaveProperty('cumulativeShotCount');
    expect(body).not.toHaveProperty('currentShotCount');
  });

  it('멱등 키와 사번 헤더를 함께 싣는다 — 사번이 없으면 서버가 거부한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    renderScreen({ writes });

    await scanTool(user);
    await user.type(await screen.findByLabelText(t.shot.inputLabel), '1250');
    await confirmShot(user);
    await user.click(screen.getByRole('button', { name: t.actions.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    expect(writes[0]?.headers.get('X-Worker-No')).toBe('3391');
    expect(writes[0]?.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('실패 뒤 같은 값으로 다시 보내면 «같은» 멱등 키다 — 두 번 더해지면 안 된다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    renderScreen({ writes, failFirstSave: true });

    await scanTool(user);
    await user.type(await screen.findByLabelText(t.shot.inputLabel), '1250');
    await confirmShot(user);
    await user.click(screen.getByRole('button', { name: t.actions.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    await confirmShot(user);
    await user.click(screen.getByRole('button', { name: t.actions.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(2);
    });

    expect(writes[1]?.headers.get('Idempotency-Key')).toBe(
      writes[0]?.headers.get('Idempotency-Key'),
    );
  });
});

describe('ToolUsageScreen — 환산', () => {
  it('비율이 서 있으면 수량을 곱한 값을 보내고 기준 수량·비율을 함께 저장한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    renderScreen({ conversionReady: true, writes });

    await scanTool(user);
    await user.click(await screen.findByRole('switch', { name: t.shot.convertedLabel }));
    await user.type(await screen.findByLabelText(t.shot.baseQtyLabel), '500');
    await confirmShot(user);
    await user.click(screen.getByRole('button', { name: t.actions.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const body = (await writes[0]?.json()) as Record<string, unknown>;

    expect(body.shotCount).toBe(1250);
    expect(body.collectionMethodCode).toBe('CONVERTED');
    expect(body.conversionBaseQty).toBe(500);
    expect(body.conversionRatio).toBe(2.5);
  });
});
