import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { setWorkerSession } from '../../patterns/worker-session';
import {
  DAILY_ASSIGNMENT,
  PASSED_INSPECTION,
  WORKER,
  WORK_ORDER,
  renderScreen,
  type StubOptions,
} from '../work-start/screen-harness';

const w = messages.workStart;
const t = messages.workPrecheckGate;

const selectName = (workOrderNo: string): string => w.list.select(workOrderNo);

beforeEach(() => {
  setWorkerSession(null);
});

afterEach(() => {
  setWorkerSession(null);
});

const pressStart = async (options: StubOptions = {}) => {
  const rendered = renderScreen(options);
  const { user } = rendered;

  await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });

  await user.click(screen.getByRole('button', { name: w.worker.open }));
  const workerDialog = await screen.findByRole('dialog', { name: w.worker.dialogTitle });
  for (const digit of WORKER.workerNo) {
    await user.click(within(workerDialog).getByRole('button', { name: digit }));
  }

  await user.click(within(workerDialog).getByRole('button', { name: w.worker.confirm }));
  await user.click(await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }));

  const start = () => screen.getByRole('button', { name: w.actions.start });

  await waitFor(() => {
    expect(start()).toBeEnabled();
  });
  await user.click(start());

  return rendered;
};

const decisions = (bodies: { url: string; body: unknown }[]) =>
  bodies
    .filter((sent) => sent.url === '/production/precheck-decisions')
    .map((sent) => sent.body as Record<string, unknown>);

const sessions = (bodies: { url: string; body: unknown }[]) =>
  bodies.filter((sent) => sent.url === '/production/work-sessions');

const EMERGENCY_ORDER = { ...WORK_ORDER, workOrderTypeCode: 'EMERGENCY' };

const NO_HISTORY: StubOptions = { inspections: [] };

describe('P-02-02 작업 전 점검 통제 — 통과', () => {
  it('주기 내 합격 이력이 있으면 게이트가 뜨지 않고 그대로 시작한다', async () => {
    const { recorded } = await pressStart();

    await waitFor(() => {
      expect(sessions(recorded.bodies)).toHaveLength(1);
    });

    expect(screen.queryByText(t.verdict.blockedMissing)).not.toBeInTheDocument();
  });

  it('통과도 판정으로 남기고 근거 점검을 함께 싣는다', async () => {
    const { recorded } = await pressStart();

    await waitFor(() => {
      expect(decisions(recorded.bodies)).toHaveLength(1);
    });

    const [decision] = decisions(recorded.bodies);
    expect(decision?.decisionCode).toBe('PASSED');
    expect(decision?.basisInspectionId).toBe(PASSED_INSPECTION.inspectionId);
  });

  it('판정 기록이 실패하면 세션을 열지 않는다', async () => {
    const { recorded } = await pressStart({ decisionStatus: 500 });

    expect(await screen.findByText(t.blocked.recordFailed)).toBeInTheDocument();
    expect(sessions(recorded.bodies)).toHaveLength(0);
  });

  it('통과 판정의 기록만 실패하면 경고로 바꿔 그리지 않는다', async () => {
    await pressStart({ decisionStatus: 500 });

    expect(await screen.findByText(t.verdict.recordRetry)).toBeInTheDocument();
    expect(screen.queryByText(t.verdict.warned)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.proceed })).not.toBeInTheDocument();
  });

  it('기록 다시 시도는 같은 판정으로 나간다', async () => {
    const { user, recorded } = await pressStart({ decisionStatus: 500 });

    await user.click(await screen.findByRole('button', { name: t.actions.retryRecord }));

    await waitFor(() => {
      expect(decisions(recorded.bodies).length).toBeGreaterThan(1);
    });

    for (const decision of decisions(recorded.bodies)) {
      expect(decision.decisionCode).toBe('PASSED');
    }
  });

  it('부여된 점검 항목이 없으면 통과한다', async () => {
    const { recorded } = await pressStart({ assignments: [], resolvedFromLevelCode: 'NONE' });

    await waitFor(() => {
      expect(sessions(recorded.bodies)).toHaveLength(1);
    });
  });
});

describe('P-02-02 작업 전 점검 통제 — 차단', () => {
  it('이력이 없고 통제 수준이 차단이면 막고 그 사실을 기록한다', async () => {
    const { recorded } = await pressStart(NO_HISTORY);

    expect(await screen.findByText(t.verdict.blockedMissing)).toBeInTheDocument();

    await waitFor(() => {
      expect(decisions(recorded.bodies)).toHaveLength(1);
    });

    expect(decisions(recorded.bodies)[0]?.decisionCode).toBe('BLOCKED');
    expect(sessions(recorded.bodies)).toHaveLength(0);
  });

  it('차단 기록이 성공하면 버튼이 다시 눌린다', async () => {
    const { recorded } = await pressStart(NO_HISTORY);

    await screen.findByText(t.verdict.blockedMissing);
    await waitFor(() => {
      expect(decisions(recorded.bodies)).toHaveLength(1);
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.actions.recheck })).toBeEnabled();
    });
  });

  it('차단 기록이 거부돼도 버튼이 잠기지 않는다', async () => {
    await pressStart({ ...NO_HISTORY, decisionStatus: 400 });

    await screen.findByText(t.verdict.blockedMissing);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.actions.recheck })).toBeEnabled();
    });
  });

  it('점검 유형을 코드가 아니라 코드 사전의 이름으로 보인다', async () => {
    await pressStart(NO_HISTORY);

    expect(await screen.findByText('일상(Daily)')).toBeInTheDocument();
    expect(screen.queryByText('DAILY')).not.toBeInTheDocument();
  });

  it('어느 점검이 없어서 막혔는지 문구에 적는다', async () => {
    await pressStart(NO_HISTORY);

    expect(
      await screen.findByText(t.verdict.blockedMissingDetail('일상(Daily)')),
    ).toBeInTheDocument();
  });

  it('통제 수준 옆에 적용 범위를 함께 보인다', async () => {
    await pressStart(NO_HISTORY);

    expect(
      await screen.findByText(`${t.verdict.levelBlock}${t.verdict.scopeSuffix('공정')}`),
    ).toBeInTheDocument();
  });

  it('점검이 불합격이면 통제 수준이 미적용이어도 막는다', async () => {
    const { recorded } = await pressStart({
      controlLevel: 'OFF',
      inspections: [{ ...PASSED_INSPECTION, overallResultCode: 'FAIL' }],
    });

    expect(await screen.findByText(t.verdict.blockedFailed)).toBeInTheDocument();
    expect(sessions(recorded.bodies)).toHaveLength(0);
  });

  it('불합격이면 긴급 작업지시여도 우회 버튼이 없다', async () => {
    await pressStart({
      workOrders: [EMERGENCY_ORDER],
      inspections: [{ ...PASSED_INSPECTION, overallResultCode: 'FAIL' }],
    });

    expect(await screen.findByText(t.verdict.blockedFailed)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.override })).not.toBeInTheDocument();
    expect(screen.getByText(t.guide.failedNoOverride)).toBeInTheDocument();
  });

  it('긴급 작업지시가 아니면 우회 버튼이 없다', async () => {
    await pressStart(NO_HISTORY);

    expect(await screen.findByText(t.verdict.blockedMissing)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.override })).not.toBeInTheDocument();
    expect(screen.getByText(t.guide.emergencyOnly)).toBeInTheDocument();
  });
});

describe('P-02-02 작업 전 점검 통제 — 경고·우회', () => {
  it('적용 정책이 없으면 경고로 다루고 그 사실을 밝힌다', async () => {
    await pressStart({ ...NO_HISTORY, policyUnresolved: true });

    expect(await screen.findByText(t.verdict.warned)).toBeInTheDocument();
    expect(screen.getByText(t.verdict.levelUnresolved)).toBeInTheDocument();
  });

  it('경고 수준에서 진행하면 그 사실을 기록하고 세션을 연다', async () => {
    const { user, recorded } = await pressStart({ ...NO_HISTORY, controlLevel: 'WARN' });

    await user.click(await screen.findByRole('button', { name: t.actions.proceed }));
    await user.click(await screen.findByRole('button', { name: t.confirm.confirm }));

    await waitFor(() => {
      expect(sessions(recorded.bodies)).toHaveLength(1);
    });

    expect(decisions(recorded.bodies)[0]?.decisionCode).toBe('WARNED');
  });

  it('긴급 작업지시는 우회로 시작하고 세션 본문에 그 사실이 실린다', async () => {
    const { user, recorded } = await pressStart({
      ...NO_HISTORY,
      workOrders: [EMERGENCY_ORDER],
    });

    await user.click(await screen.findByRole('button', { name: t.actions.override }));
    await user.click(await screen.findByRole('button', { name: t.confirm.confirm }));

    await waitFor(() => {
      expect(sessions(recorded.bodies)).toHaveLength(1);
    });

    const decision = decisions(recorded.bodies).at(-1);
    expect(decision?.decisionCode).toBe('OVERRIDDEN');
    expect(decision?.overrideReasonCode).toBe('EMERGENCY_WORK_ORDER');

    const session = sessions(recorded.bodies)[0]?.body as Record<string, unknown>;
    expect(session.controlOverride).toEqual({ reasonCode: 'EMERGENCY_WORK_ORDER' });
  });
});

describe('P-02-02 작업 전 점검 통제 — 판정할 수 없을 때', () => {
  it('점검 이력 조회가 실패하면 시작하지 않고 사유를 말한다', async () => {
    const { recorded } = await pressStart({ inspectionsStatus: 500 });

    expect(await screen.findByText(t.blocked.lookupFailed)).toBeInTheDocument();
    expect(sessions(recorded.bodies)).toHaveLength(0);
    expect(decisions(recorded.bodies)).toHaveLength(0);
  });

  it('통제 수준 조회가 실패해도 시작하지 않는다', async () => {
    const { recorded } = await pressStart({ policyStatus: 500 });

    expect(await screen.findByText(t.blocked.lookupFailed)).toBeInTheDocument();
    expect(sessions(recorded.bodies)).toHaveLength(0);
  });

  it('열린 고장은 건수를 보이되 막지 않는다', async () => {
    const { user, recorded } = await pressStart({
      ...NO_HISTORY,
      controlLevel: 'WARN',
      openBreakdownCount: 1,
    });

    expect(await screen.findByText(t.history.openBreakdowns(1))).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: t.actions.proceed }));
    await user.click(await screen.findByRole('button', { name: t.confirm.confirm }));

    await waitFor(() => {
      expect(sessions(recorded.bodies)).toHaveLength(1);
    });
  });

  it('주기 창의 시작일을 조회 기간으로 싣는다', async () => {
    const { recorded } = await pressStart({
      assignments: [{ ...DAILY_ASSIGNMENT, cycleTypeCode: 'MONTH', cycleBaseDate: '2026-01-15' }],
    });

    await waitFor(() => {
      expect(recorded.urls.some((url) => url.includes('/maintenance/inspections'))).toBe(true);
    });

    const asked = recorded.urls.find((url) => url.startsWith('/maintenance/inspections'));
    expect(asked).toContain('inspectedFrom=');
    expect(asked).not.toContain('inspectedFrom=2026-01-15');
  });

  it('돌아가기를 누르면 작업지시 선택으로 돌아간다', async () => {
    const { user, recorded } = await pressStart(NO_HISTORY);

    await user.click(await screen.findByRole('button', { name: t.actions.back }));

    expect(screen.queryByText(t.verdict.blockedMissing)).not.toBeInTheDocument();
    expect(sessions(recorded.bodies)).toHaveLength(0);
  });
});
