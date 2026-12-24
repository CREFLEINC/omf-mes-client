import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, jsonResponse } from '../../../test/api-harness';
import { messages } from '@omf-mes/i18n';
import { TerminalConnections, terminalCheckOf, useTerminalDirectory } from './terminal-connections';

const c = messages.erpWorkOrderFlow.process.release.checks;
const workOrder = {
  workOrderId: 10,
  workOrderNo: 'WO-10',
  productionPlanId: 1,
  operationName: '사출',
  processId: 2,
  plannedEquipmentId: 9,
  orderQty: 10,
  uomId: 1,
  itemId: 1,
  statusCode: 'PLANNED',
  priorityNo: 1,
};
const terminal = (id: number, plantId = 1, equipmentId: number | null = 9) => ({
  terminalId: id,
  terminalCode: `POP-${id}`,
  plantId,
  equipmentId,
  equipmentCode: 'EQ9',
  equipmentName: '사출기',
  terminalTypeCode: 'POP',
  statusCode: 'RUNNING',
  isActive: true,
});
describe('배포 연결 단말기 조회', () => {
  it('설비 또는 공정이 연결된 같은 공장 단말기와 실행 권한을 표시한다', async () => {
    const fetch = vi.fn(async (request: Request) => {
      expect(request.method).toBe('GET');
      const url = new URL(request.url);
      if (url.pathname.endsWith('/equipments/9'))
        return jsonResponse({
          equipment: { equipmentId: 9, equipmentCode: 'EQ9', equipmentName: '사출기' },
        });
      if (url.pathname.endsWith('/terminals'))
        return jsonResponse({
          items: [terminal(1), terminal(2, 1, 99), terminal(3, 2)],
          page: { page: 1, size: 200, total: 3 },
        });
      return jsonResponse({
        items: [{ processId: 2, processName: '사출', canStartWork: true, canInputResult: true }],
      });
    });
    renderWithProviders(<TerminalConnections plantId={1} workOrder={workOrder} />, { fetch });
    const table = await screen.findByRole('table');
    expect(table).toHaveTextContent('POP-1');
    expect(table).toHaveTextContent('POP-2');
    expect(table).not.toHaveTextContent('POP-3');
    expect(table).toHaveTextContent('작업 시작');
    expect(table).toHaveTextContent('실적 입력');
    expect(screen.queryByRole('columnheader', { name: '연결 기준' })).toBeNull();
  });
  it('단말기가 없고 설비가 미배정이면 재조회 시 설비를 조회하지 않는다', async () => {
    const fetch = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe('/mdm/terminals');
      return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
    });
    renderWithProviders(
      <TerminalConnections plantId={1} workOrder={{ ...workOrder, plannedEquipmentId: null }} />,
      { fetch },
    );
    await screen.findByText('설비 또는 공정에 연결된 단말기가 없습니다.');
    await userEvent.setup().click(screen.getByRole('button', { name: '단말기 다시 조회' }));
    expect(screen.getByText('미배정')).toBeVisible();
  });
  it('확인 결과 — 연결 단말기가 있으면 대수와 상태, 없으면 확인 필요다. 줄 안에서는 제목 · 공정 칸을 되풀이하지 않는다', async () => {
    const Check = () => {
      const directory = useTerminalDirectory(1);
      return (
        <>
          <TerminalConnections plain plantId={1} workOrder={workOrder} />
          <output aria-label="확인 결과">
            {JSON.stringify([
              terminalCheckOf(directory, workOrder),
              terminalCheckOf(directory, { ...workOrder, plannedEquipmentId: null, processId: 99 }),
            ])}
          </output>
        </>
      );
    };
    renderWithProviders(<Check />, {
      fetch: async (request: Request) => {
        const url = new URL(request.url);
        if (url.pathname.endsWith('/equipments/9'))
          return jsonResponse({
            equipment: { equipmentId: 9, equipmentCode: 'EQ9', equipmentName: '사출기' },
          });
        if (url.pathname.endsWith('/terminals'))
          return jsonResponse({ items: [terminal(1)], page: { page: 1, size: 200, total: 1 } });
        return jsonResponse({ items: [{ processId: 2, canStartWork: true }] });
      },
    });
    await screen.findByRole('table');
    expect(JSON.parse(screen.getByLabelText('확인 결과').textContent ?? '')).toEqual([
      { state: 'ok', summary: [c.terminalCount(1), 'POP-1 가동 중'] },
      { state: 'warn', summary: [], alerts: [c.terminalNone] },
    ]);
    expect(screen.queryByRole('heading', { name: '연결 단말기' })).toBeNull();
    expect(screen.queryByText('배정 설비')).toBeNull();
    expect(screen.getByRole('button', { name: '단말기 다시 조회' })).toBeEnabled();
  });
  it('미사용 단말은 연결 대수에서 빼고, 모두 미사용이면 확인 필요로 알린다', async () => {
    const Check = ({ inactiveOnly }: { inactiveOnly: boolean }) => {
      const directory = useTerminalDirectory(1);
      return (
        <>
          <TerminalConnections plain plantId={1} workOrder={workOrder} />
          <output aria-label={inactiveOnly ? '모두 미사용' : '하나 미사용'}>
            {JSON.stringify(terminalCheckOf(directory, workOrder))}
          </output>
        </>
      );
    };
    const fetchFor = (items: ReturnType<typeof terminal>[]) => async (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith('/equipments/9'))
        return jsonResponse({
          equipment: { equipmentId: 9, equipmentCode: 'EQ9', equipmentName: '사출기' },
        });
      if (url.pathname.endsWith('/terminals'))
        return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
      return jsonResponse({ items: [{ processId: 2, canStartWork: true }] });
    };
    const view = renderWithProviders(<Check inactiveOnly={false} />, {
      fetch: fetchFor([terminal(1), { ...terminal(2), isActive: false }]),
    });
    await screen.findByRole('table');
    expect(JSON.parse(screen.getByLabelText('하나 미사용').textContent ?? '')).toEqual({
      state: 'ok',
      summary: [c.terminalCount(1), 'POP-1 가동 중'],
    });
    view.unmount();

    renderWithProviders(<Check inactiveOnly />, {
      fetch: fetchFor([{ ...terminal(2), isActive: false }]),
    });
    await screen.findByRole('table');
    expect(JSON.parse(screen.getByLabelText('모두 미사용').textContent ?? '')).toEqual({
      state: 'warn',
      summary: [],
      alerts: [c.terminalInactiveOnly(1)],
    });
  });
  it('공장을 모르면 단말기를 묻지 않고 확인 칸도 두지 않는다', () => {
    const fetch = vi.fn();
    const Check = () => (
      <output aria-label="확인 결과">
        {String(terminalCheckOf(useTerminalDirectory(undefined), workOrder))}
      </output>
    );
    renderWithProviders(<Check />, { fetch });
    expect(screen.getByLabelText('확인 결과')).toHaveTextContent('undefined');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('연동 단말은 공정 · 설비와 상관없이 같은 공장 모든 작업지시에 연결로 센다', async () => {
    const tracking = (isActive: boolean) => ({
      ...terminal(7, 1, null),
      terminalCode: 'FT-1',
      terminalTypeCode: 'TRACKING_SYSTEM',
      isActive,
    });
    const otherWorkOrder = { ...workOrder, plannedEquipmentId: null, processId: 99 };
    const Check = ({ label }: { label: string }) => {
      const directory = useTerminalDirectory(1);
      return (
        <>
          <TerminalConnections plain plantId={1} workOrder={otherWorkOrder} />
          <output aria-label={label}>
            {JSON.stringify(terminalCheckOf(directory, otherWorkOrder))}
          </output>
        </>
      );
    };
    const fetchFor = (items: ReturnType<typeof tracking>[]) =>
      vi.fn(async (request: Request) => {
        expect(new URL(request.url).pathname).toBe('/mdm/terminals');
        return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
      });
    const view = renderWithProviders(<Check label="켜짐" />, { fetch: fetchFor([tracking(true)]) });
    const table = await screen.findByRole('table');
    expect(table).toHaveTextContent('FT-1');
    expect(table).toHaveTextContent('연동 시스템');
    expect(table).toHaveTextContent('공장 전체 작업지시');
    expect(JSON.parse(screen.getByLabelText('켜짐').textContent ?? '')).toEqual({
      state: 'ok',
      summary: [c.terminalCount(1), 'FT-1 가동 중'],
    });
    view.unmount();

    renderWithProviders(<Check label="꺼짐" />, { fetch: fetchFor([tracking(false)]) });
    await screen.findByRole('table');
    expect(JSON.parse(screen.getByLabelText('꺼짐').textContent ?? '')).toEqual({
      state: 'warn',
      summary: [],
      alerts: [c.terminalInactiveOnly(1)],
    });
  });
});
