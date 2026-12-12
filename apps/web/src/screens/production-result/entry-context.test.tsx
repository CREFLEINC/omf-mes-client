import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { useWorkerSession } from '../../patterns/worker-session';
import { setWorkerSession } from '../../patterns/worker-session';
import { renderWithProviders } from '../../test/api-harness';

import { canWrite, useResultEntry } from './entry-context';

const Probe = () => {
  const entry = useResultEntry();

  return <output>{`${String(entry.workerNo)}/${String(canWrite(entry))}`}</output>;
};

const ShellIdentity = ({ children }: { children: React.ReactNode }) => {
  const session = useWorkerSession();

  return (
    <PopIdentityProvider
      value={{
        terminalId: 1001,
        processes: [{ processId: 1001 }],
        equipment: null,
        workerNo: session?.worker.workerNo ?? null,
      }}
    >
      {children}
    </PopIdentityProvider>
  );
};

const renderProbe = (route: string) =>
  renderWithProviders(
    <ShellIdentity>
      <Probe />
    </ShellIdentity>,
    { route },
  );

const reading = (): string | null => screen.getByRole('status').textContent;

describe('useResultEntry — 개발 셸 아래의 귀속 사번', () => {
  afterEach(() => {
    setWorkerSession(null);
  });

  it('⛔ 세션 없이 주소로 열면 사번이 비고 저장이 막힌다 — 데모 사번으로 메우지 않는다', () => {
    renderProbe('/pop/production-result?workOrderId=11002');

    expect(reading()).toBe('null/false');
  });

  it('진입 화면이 지정한 작업자를 그대로 이어받는다', () => {
    setWorkerSession({
      worker: {
        workerId: 1001,
        workerNo: '100027',
        workerName: '김작업',
        businessUnitId: 1,
        plantId: 10,
        statusCode: 'ACTIVE',
        isActive: true,
      },
      assignedAt: '2026-09-11T08:00:00+09:00',
      isOtherPlant: false,
    });

    renderProbe('/pop/production-result?workOrderId=11002');

    expect(reading()).toBe('100027/true');
  });
});
