import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PlanUpdateNotice } from './plan-update-notice';

const t = messages.partsIqcInspection.planUpdate;
const initial = {
  versionNo: 3,
  currentVersionId: 10,
  currentPlanVersion: 1,
  latestVersionId: 20,
  latestPlanVersion: 2,
  available: true,
  blockedReason: null as string | null,
};
const mount = (dirty = false, initialData = initial) => {
  let data = initialData;
  const writes: unknown[] = [];
  const fetch = createStubFetch([
    {
      match: (r) => r.method === 'GET' && new URL(r.url).pathname.endsWith('/plan-update'),
      respond: () => jsonResponse(data),
    },
    {
      match: (r) => r.method === 'POST' && new URL(r.url).pathname.endsWith(':apply-latest-plan'),
      respond: async (r) => {
        writes.push(await r.json());
        data = {
          ...data,
          currentVersionId: 20,
          currentPlanVersion: 2,
          versionNo: 4,
          available: false,
        };
        return jsonResponse(data);
      },
    },
  ]);
  renderWithProviders(<PlanUpdateNotice requestId={1} dirty={dirty} />, { fetch });
  return writes;
};

describe('검사 기준 최신판 안내', () => {
  it('새 기준을 안내하고 현재 기준 유지를 고르면 서버를 바꾸지 않는다', async () => {
    const writes = mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: t.apply }));
    expect(screen.getByRole('dialog')).toHaveTextContent(t.versions(1, 2));
    await user.click(screen.getByRole('button', { name: t.keep }));
    expect(writes).toHaveLength(0);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('확인 후 최신판 id와 의뢰 버전을 보내고 갱신 안내를 닫는다', async () => {
    const writes = mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: t.apply }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.apply }));
    await waitFor(() => expect(writes).toEqual([{ versionNo: 3, inspectionPlanVersionId: 20 }]));
    await waitFor(() => expect(screen.queryByText(t.title)).toBeNull());
  });
  it('입력 중인 값이 있으면 적용 버튼을 막는다', async () => {
    mount(true);
    expect(await screen.findByRole('button', { name: t.apply })).toBeDisabled();
    expect(screen.getByText(t.unsaved)).toBeInTheDocument();
  });
  it('이미 저장된 결과가 있으면 기준 변경을 막는다', async () => {
    mount(false, { ...initial, available: false, blockedReason: '저장된 결과가 있습니다.' });
    expect(await screen.findByRole('button', { name: t.apply })).toBeDisabled();
    expect(screen.getByText(t.resultsExist)).toBeInTheDocument();
  });
});

it('최신판 확인이 실패하면 재시도하고 확인 전에는 적용하지 않는다', async () => {
  let failing = true;
  const user = userEvent.setup();
  renderWithProviders(<PlanUpdateNotice requestId={1} />, { fetch: createStubFetch([
    { match: () => true, respond: () => failing ? jsonResponse({ errors: [] }, { status: 503 }) : jsonResponse(initial) },
  ]) });
  expect(await screen.findByText(t.checkFailed)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: t.apply })).toBeNull();
  failing = false;
  await user.click(screen.getByRole('button', { name: t.retry }));
  expect(await screen.findByRole('button', { name: t.apply })).toBeEnabled();
});
