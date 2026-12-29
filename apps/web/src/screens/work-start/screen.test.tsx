import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setWorkerSession } from '../../patterns/worker-session';
import {
  EQUIPMENT_ID,
  OPEN_PROCESS,
  PROCESS_ID,
  TERMINAL,
  WORKER,
  WORK_ORDER,
  listUrls,
  renderScreen,
} from './screen-harness';

const t = messages.workStart;

const selectName = (workOrderNo: string): string => t.list.select(workOrderNo);

const enterWorkerNo = async (user: ReturnType<typeof renderScreen>['user'], workerNo: string) => {
  if (screen.queryByRole('dialog', { name: t.worker.dialogTitle }) === null) {
    await user.click(screen.getByRole('button', { name: t.worker.open }));
  }
  const dialog = await screen.findByRole('dialog', { name: t.worker.dialogTitle });

  for (const digit of workerNo) {
    await user.click(within(dialog).getByRole('button', { name: digit }));
  }

  await user.click(within(dialog).getByRole('button', { name: t.worker.confirm }));
};

const startButton = () => screen.getByRole('button', { name: t.actions.start });

const equipmentSelect = () => screen.getByRole('combobox', { name: t.list.equipmentLabel });

const chooseEquipment = async (user: ReturnType<typeof renderScreen>['user'], label: string) => {
  await user.click(equipmentSelect());
  const dialog = await screen.findByRole('dialog');
  await user.click(await within(dialog).findByRole('option', { name: label }));
};

const sessionBodies = (
  bodies: ReturnType<typeof renderScreen>['recorded']['bodies'],
): ReturnType<typeof renderScreen>['recorded']['bodies'] =>
  bodies.filter((sent) => sent.url === '/production/work-sessions');

const decisionBodies = (
  bodies: ReturnType<typeof renderScreen>['recorded']['bodies'],
): ReturnType<typeof renderScreen>['recorded']['bodies'] =>
  bodies.filter((sent) => sent.url === '/production/precheck-decisions');

beforeEach(() => {
  setWorkerSession(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  setWorkerSession(null);
});

describe('P-02-01 작업 시작 — 단말 게이팅', () => {
  const pickWithWorker = async (user: ReturnType<typeof renderScreen>['user']) => {
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(user, WORKER.workerNo);
    await user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
  };
  const continueButton = () => screen.getByRole('button', { name: t.actions.continueToSession });
  const OTHER_TERMINAL_SESSION = {
    workSessionId: 9811,
    workOrderId: WORK_ORDER.workOrderId,
    sessionNo: 1,
    terminalId: 9101,
    terminalCode: 'SYN-POP-FRONT',
    startedAt: '2026-09-02T09:12:00+07:00',
    statusCode: 'RUNNING',
  };

  it('설비가 매핑되지 않은 단말도 설비 축 없이 목록을 받고 시작할 수 있다', async () => {
    const rendered = renderScreen({
      terminal: { ...TERMINAL, equipmentId: null, equipmentCode: null, equipmentName: null },
    });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    const [first] = listUrls(rendered.recorded.urls);
    expect(first).toContain('open=true');
    expect(first).not.toContain('plannedEquipmentId');
    expect(first).not.toContain('includeUnplannedEquipment');
    expect(screen.queryByRole('combobox', { name: t.list.equipmentLabel })).not.toBeInTheDocument();
    expect(screen.queryByText(t.list.equipmentUnknown)).not.toBeInTheDocument();

    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    await waitFor(() => expect(startButton()).toBeEnabled());
    await rendered.user.click(startButton());

    await waitFor(() => expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1));
    expect(sessionBodies(rendered.recorded.bodies)[0]?.body).toEqual(
      expect.objectContaining({ equipmentId: EQUIPMENT_ID }),
    );
    expect(decisionBodies(rendered.recorded.bodies).map((sent) => sent.body)).toEqual([
      expect.objectContaining({ equipmentId: EQUIPMENT_ID }),
    ]);
  });

  it('단말에도 W/O 에도 설비가 없으면 점검 없이 바로 시작한다', async () => {
    const { plannedEquipmentId: _ignored, ...withoutEquipment } = WORK_ORDER;
    const rendered = renderScreen({
      terminal: { ...TERMINAL, equipmentId: null, equipmentCode: null, equipmentName: null },
      workOrders: [withoutEquipment],
    });

    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    await waitFor(() => expect(startButton()).toBeEnabled());

    const selection = screen.getByRole('group', { name: t.selection.title });
    const head = selection.querySelector('.ws-sel-top') as HTMLElement;
    expect(within(head).getByText(t.list.unassignedEquipmentBadge)).toBeInTheDocument();
    expect(within(selection).queryByText(t.selection.equipment)).toBeNull();
    await rendered.user.click(startButton());

    await waitFor(() => expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1));
    expect(decisionBodies(rendered.recorded.bodies)).toHaveLength(0);
    expect(sessionBodies(rendered.recorded.bodies)[0]?.body).not.toHaveProperty('equipmentId');
  });

  describe('자재 확보 확인', () => {
    const material = messages.productionResult.flow.materialShortageCheck;
    const { plannedEquipmentId: _ignored, ...withoutEquipment } = WORK_ORDER;
    const noEquipment = {
      ...TERMINAL,
      equipmentId: null,
      equipmentCode: null,
      equipmentName: null,
    };
    const checkUrls = (urls: string[]): string[] =>
      urls.filter((url) => url.includes('/result-check'));

    it('켠 공정의 W/O 는 제품 1개분 자재가 없으면 시작하지 않고 자재 부족 창을 띄운다', async () => {
      const rendered = renderScreen({
        terminal: noEquipment,
        workOrders: [{ ...withoutEquipment, materialReadyRequired: true }],
        materialShortage: {
          items: [
            {
              itemId: 901,
              itemCode: 'SCR-01',
              itemName: '나사',
              uomId: 1,
              uomCode: 'EA',
              requiredQty: 4,
              heldQty: 0,
              shortageQty: 4,
            },
          ],
        },
      });

      await enterWorkerNo(rendered.user, WORKER.workerNo);
      await rendered.user.click(
        await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
      );
      await waitFor(() => expect(startButton()).toBeEnabled());
      await rendered.user.click(startButton());

      const notice = await screen.findByRole('dialog', { name: material.startTitle });
      expect(notice).toHaveTextContent(material.startLead);
      expect(within(notice).getByRole('row', { name: /SCR-01/u })).toHaveTextContent('4 EA');
      expect(checkUrls(rendered.recorded.urls)[0]).toContain('goodQty=1');
      // 반제품은 시작 뒤에만 투입 스캔할 수 있어 시작 확인은 재공 재고로 보게 한다(#2693).
      expect(checkUrls(rendered.recorded.urls)[0]).toContain('purpose=START');

      await rendered.user.click(within(notice).getByRole('button', { name: material.ok }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: material.startTitle })).toBeNull();
      });
      expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(0);
    });

    it('켠 공정이라도 자재가 있으면 그대로 시작한다', async () => {
      const rendered = renderScreen({
        terminal: noEquipment,
        workOrders: [{ ...withoutEquipment, materialReadyRequired: true }],
        materialShortage: { items: [] },
      });

      await enterWorkerNo(rendered.user, WORKER.workerNo);
      await rendered.user.click(
        await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
      );
      await waitFor(() => expect(startButton()).toBeEnabled());
      await rendered.user.click(startButton());

      await waitFor(() => expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1));
      expect(checkUrls(rendered.recorded.urls)).toHaveLength(1);
    });

    it('확인을 기다리는 동안 W/O 선택을 풀면 늦게 온 응답으로 시작하지 않는다', async () => {
      let release: () => void = () => undefined;
      const materialCheckGate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const rendered = renderScreen({
        terminal: noEquipment,
        workOrders: [{ ...withoutEquipment, materialReadyRequired: true }],
        materialShortage: { items: [] },
        materialCheckGate,
      });

      await enterWorkerNo(rendered.user, WORKER.workerNo);
      const pick = await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      await rendered.user.click(pick);
      await waitFor(() => expect(startButton()).toBeEnabled());
      await rendered.user.click(startButton());
      await waitFor(() => expect(checkUrls(rendered.recorded.urls)).toHaveLength(1));

      await rendered.user.click(pick);
      release();
      await materialCheckGate;
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(0);
    });

    it('끈 공정의 W/O 는 자재를 확인하지 않는다', async () => {
      const rendered = renderScreen({ terminal: noEquipment, workOrders: [withoutEquipment] });

      await enterWorkerNo(rendered.user, WORKER.workerNo);
      await rendered.user.click(
        await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
      );
      await waitFor(() => expect(startButton()).toBeEnabled());
      await rendered.user.click(startButton());

      await waitFor(() => expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1));
      expect(checkUrls(rendered.recorded.urls)).toHaveLength(0);
    });
  });

  it('단말에 설비가 있으면 W/O 계획 설비가 달라도 단말 설비로 점검하고 시작한다', async () => {
    const rendered = renderScreen({
      workOrders: [{ ...WORK_ORDER, plannedEquipmentId: EQUIPMENT_ID + 7 }],
    });

    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    await waitFor(() => expect(startButton()).toBeEnabled());
    await rendered.user.click(startButton());

    await waitFor(() => expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1));
    expect(decisionBodies(rendered.recorded.bodies).map((sent) => sent.body)).toEqual([
      expect.objectContaining({ equipmentId: EQUIPMENT_ID }),
    ]);
    expect(sessionBodies(rendered.recorded.bodies)[0]?.body).toEqual(
      expect.objectContaining({ equipmentId: EQUIPMENT_ID }),
    );
  });

  it('단말·공정을 모르면 조회하지 않고 사유를 말한다', async () => {
    const { recorded } = renderScreen({
      identity: { terminalId: null, processes: null, equipment: null, workerNo: null },
    });

    expect(await screen.findByText(t.blocked.unidentified)).toBeInTheDocument();
    expect(recorded.urls.some((url) => url.includes('/processes'))).toBe(false);
  });
});

describe('P-02-01 작업 시작 — 목록 조회 축', () => {
  it('목록 정렬은 계획 시작 일시로 서버에 싣고, 처음은 오래된순이며 누르면 최신순으로 다시 묻는다', async () => {
    const tall = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(2000);
    const { recorded, user } = renderScreen();

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    expect(listUrls(recorded.urls)[0]).toContain('sort=plannedStartAt%2Casc');

    await user.click(await screen.findByRole('button', { name: /오래된순$/u }));

    await waitFor(() => {
      const last = listUrls(recorded.urls).at(-1);
      expect(last).toContain('sort=plannedStartAt%2Cdesc');
      expect(last).toContain('page=1');
    });
    expect(await screen.findByRole('button', { name: /최신순$/u })).toBeInTheDocument();
    tall.mockRestore();
  });

  it('목록에 누적 양품 축을 함께 싣는다', async () => {
    const { recorded } = renderScreen();

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });

    expect(listUrls(recorded.urls)[0]).toContain('withProgress=true');
  });

  describe('설비 칸', () => {
    const OTHER_EQUIPMENT = {
      equipmentId: EQUIPMENT_ID + 1,
      equipmentCode: 'SYN-PRS-02',
      equipmentName: '합성 프레스 2호기',
    };
    const EQUIPMENTS = [
      {
        equipmentId: EQUIPMENT_ID,
        equipmentCode: 'SYN-PRS-01',
        equipmentName: '합성 프레스 1호기',
      },
      OTHER_EQUIPMENT,
    ];
    const OTHER_WO = {
      ...WORK_ORDER,
      workOrderId: 8201,
      workOrderNo: 'SYN-WO-0201',
      plannedEquipmentId: TERMINAL.equipmentId + 1,
    };
    const resetButton = () => screen.queryByRole('button', { name: t.list.resetToDefault });

    it('처음에는 단말 설비이고 [기본 설비로]가 없다', async () => {
      const { recorded } = renderScreen();

      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      expect(screen.getByRole('region', { name: t.list.title })).toBeInTheDocument();
      expect(equipmentSelect()).toHaveTextContent(TERMINAL.equipmentName);
      expect(resetButton()).toBeNull();
      expect(screen.queryByRole('radio')).toBeNull();
      const [first] = listUrls(recorded.urls);
      expect(first).toContain(`plannedEquipmentId=${String(EQUIPMENT_ID)}`);
      expect(first).toContain('includeUnplannedEquipment=true');
      expect(recorded.urls.some((url) => url.startsWith('/mdm/equipments'))).toBe(false);
    });

    it('다른 설비를 고르면 그 설비로만 묻고, [기본 설비로]가 서고 누르면 돌아온다', async () => {
      const { user, recorded } = renderScreen({
        equipments: EQUIPMENTS,
        workOrdersByEquipment: { [OTHER_EQUIPMENT.equipmentId]: [OTHER_WO] },
      });

      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      await chooseEquipment(user, '합성 프레스 2호기 (SYN-PRS-02)');

      await screen.findByRole('button', { name: selectName(OTHER_WO.workOrderNo) });
      expect(screen.queryByRole('button', { name: selectName(WORK_ORDER.workOrderNo) })).toBeNull();
      const last = listUrls(recorded.urls).at(-1) ?? '';
      expect(last).toContain(`plannedEquipmentId=${String(OTHER_EQUIPMENT.equipmentId)}`);
      expect(last).not.toContain('includeUnplannedEquipment');
      expect(equipmentSelect()).toHaveTextContent('합성 프레스 2호기');
      expect(screen.getByRole('region', { name: t.list.title })).toBeInTheDocument();

      const reset = resetButton();
      expect(reset).not.toBeNull();
      await user.click(reset as HTMLElement);

      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      expect(resetButton()).toBeNull();
      expect(equipmentSelect()).toHaveTextContent(TERMINAL.equipmentName);
      expect(listUrls(recorded.urls).at(-1)).toContain('includeUnplannedEquipment=true');
    });

    it('「전체 설비」는 설비 축 없이 묻고 [기본 설비로]가 선다', async () => {
      const { user, recorded } = renderScreen();

      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      await chooseEquipment(user, t.list.allOption);

      await waitFor(() => {
        expect(listUrls(recorded.urls).at(-1)).not.toContain('plannedEquipmentId');
      });
      expect(equipmentSelect()).toHaveTextContent(t.list.allOption);
      expect(resetButton()).not.toBeNull();
    });
  });

  it('「전체 보기」는 설비 축만 뺀다', async () => {
    const { user, recorded } = renderScreen();

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await chooseEquipment(user, t.list.allOption);

    await waitFor(() => {
      expect(listUrls(recorded.urls).length).toBeGreaterThan(1);
    });

    const last = listUrls(recorded.urls).at(-1) ?? '';
    expect(last).toContain('open=true');
    expect(last).not.toContain('plannedEquipmentId');
    expect(last).not.toContain('includeUnplannedEquipment');
  });

  it('설비를 못 받으면 기본 목록을 묻지 않고 사유를 보인다', async () => {
    const { recorded } = renderScreen({ terminalStatus: 500 });

    expect(await screen.findByText(t.list.equipmentUnknown)).toBeInTheDocument();
    expect(screen.queryByText(t.list.empty(TERMINAL.equipmentName))).not.toBeInTheDocument();
    expect(listUrls(recorded.urls)).toHaveLength(0);
  });
});

describe('P-02-01 작업 시작 — 세션 열기', () => {
  const openStart = async () => {
    const rendered = renderScreen();

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    return rendered;
  };

  it('본문에 단말·작업자·교대를 싣지 않고 사번은 헤더로 보낸다', async () => {
    const { user, recorded } = await openStart();

    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await user.click(startButton());

    await waitFor(() => {
      expect(sessionBodies(recorded.bodies)).toHaveLength(1);
    });

    const sent = sessionBodies(recorded.bodies)[0];
    if (sent === undefined) throw new Error('요청이 기록되지 않았습니다.');

    expect(sent.url).toBe('/production/work-sessions');

    const body = sent.body as Record<string, unknown>;
    expect(body.workOrderId).toBe(WORK_ORDER.workOrderId);
    expect(body.equipmentId).toBe(EQUIPMENT_ID);
    expect(body).not.toHaveProperty('terminalId');
    expect(body).not.toHaveProperty('workerId');
    expect(body).not.toHaveProperty('workerIds');
    expect(body).not.toHaveProperty('shiftId');

    expect(sent.headers['x-worker-no']).toBe(WORKER.workerNo);
    expect(sent.headers['idempotency-key']).toBeTruthy();
  });

  it('실패한 뒤 다시 눌러도 같은 멱등 키로 나간다', async () => {
    let seconds = 1;
    vi.spyOn(Date.prototype, 'getSeconds').mockImplementation(() => seconds);

    const rendered = renderScreen({ startStatus: 500 });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });

    await rendered.user.click(startButton());
    await screen.findByText(t.result.startFailed);

    seconds = 9;
    await rendered.user.click(startButton());

    await waitFor(() => {
      expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(2);
    });

    const [first, second] = sessionBodies(rendered.recorded.bodies);
    if (first === undefined || second === undefined) throw new Error('두 번 나가지 않았습니다.');

    expect(second.headers['idempotency-key']).toBe(first.headers['idempotency-key']);
    expect((second.body as Record<string, unknown>).startedAt).toBe(
      (first.body as Record<string, unknown>).startedAt,
    );
  });

  it('다른 작업지시를 고르면 새 멱등 키로 나가고 시각도 새로 잡는다', async () => {
    let seconds = 1;
    vi.spyOn(Date.prototype, 'getSeconds').mockImplementation(() => seconds);

    const other = {
      ...WORK_ORDER,
      workOrderId: WORK_ORDER.workOrderId + 1,
      workOrderNo: 'SYN-WO-0102',
    };
    const rendered = renderScreen({ startStatus: 500, workOrders: [WORK_ORDER, other] });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());
    await screen.findByText(t.result.startFailed);

    seconds = 9;
    await rendered.user.click(screen.getByRole('button', { name: selectName(other.workOrderNo) }));
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());

    await waitFor(() => {
      expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(2);
    });

    const [first, second] = sessionBodies(rendered.recorded.bodies);
    if (first === undefined || second === undefined) throw new Error('두 번 나가지 않았습니다.');

    expect(second.headers['idempotency-key']).not.toBe(first.headers['idempotency-key']);
    expect((second.body as Record<string, unknown>).startedAt).not.toBe(
      (first.body as Record<string, unknown>).startedAt,
    );
  });
});

describe('P-02-01 작업 시작 — 누르면 반드시 무언가 말한다(#1148)', () => {
  const OPEN_SESSION = {
    workSessionId: 9801,
    workOrderId: WORK_ORDER.workOrderId,
    sessionNo: 1,
    terminalId: 9101,
    startedAt: '2026-09-02T08:10:00+09:00',
    statusCode: 'SYN_RUNNING',
  };

  const selectWorkOrder = async (rendered: ReturnType<typeof renderScreen>) => {
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
  };

  describe('중단됐지만 열린 세션이 없는 지시', () => {
    const HELD = { ...WORK_ORDER, statusCode: 'SUSPENDED' };
    const restartButton = () => screen.getByRole('button', { name: t.actions.restart });

    it('작업 시작과 같이 점검 판정을 남긴 뒤 새 세션을 열고 다시 시작했다고 알린다', async () => {
      const rendered = renderScreen({ workOrders: [HELD] });

      await selectWorkOrder(rendered);
      await waitFor(() => {
        expect(restartButton()).toBeEnabled();
      });
      await rendered.user.click(restartButton());

      expect(
        await screen.findByText(t.result.restarted(WORK_ORDER.workOrderNo)),
      ).toBeInTheDocument();
      const urls = rendered.recorded.bodies.map((sent) => sent.url);
      expect(urls.indexOf('/production/precheck-decisions')).toBeGreaterThanOrEqual(0);
      expect(urls.indexOf('/production/precheck-decisions')).toBeLessThan(
        urls.indexOf('/production/work-sessions'),
      );
      expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1);
      expect(urls.some((url) => url.includes('/events') || url.includes(':resume'))).toBe(false);
    });

    it('열린 세션 조회가 실패하면 다시 시작으로 보내지 않고 사유를 말한다', async () => {
      const rendered = renderScreen({ workOrders: [HELD], openSessionsStatus: 500 });

      await selectWorkOrder(rendered);

      expect(await screen.findByText(t.resume.sessionLookupFailed)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.actions.restart })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: t.actions.resume })).toBeDisabled();
      expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(0);
    });
  });

  describe('중단 세션이 열린 지시', () => {
    it('재개하면 다시 읽은 목록에서 그 지시가 진행 중으로 선다', async () => {
      const rendered = renderScreen({
        workOrders: [{ ...WORK_ORDER, statusCode: 'SUSPENDED' }],
        workOrdersAfter: [{ ...WORK_ORDER, statusCode: 'IN_PROGRESS' }],
        openSessions: [OPEN_SESSION],
      });

      await selectWorkOrder(rendered);
      expect(
        within(screen.getByRole('button', { name: selectName(WORK_ORDER.workOrderNo) })).getByText(
          t.list.status.suspended,
        ),
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.actions.resume })).toBeEnabled();
      });
      const before = listUrls(rendered.recorded.urls).length;
      await rendered.user.click(screen.getByRole('button', { name: t.actions.resume }));

      expect(await screen.findByText(t.result.resumed(WORK_ORDER.workOrderNo))).toBeInTheDocument();
      await waitFor(() => {
        expect(listUrls(rendered.recorded.urls).length).toBeGreaterThan(before);
      });
      await waitFor(() => {
        expect(
          within(
            screen.getByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
          ).queryByText(t.list.status.suspended),
        ).not.toBeInTheDocument();
      });
    });
  });

  it('판정을 기록하는 동안 시작 버튼이 진행 중으로 잠긴다', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const rendered = renderScreen({ decisionGate: gate });

    await selectWorkOrder(rendered);
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());

    const starting = await screen.findByRole('button', { name: t.actions.starting });
    expect(starting).toBeDisabled();

    release();
    await waitFor(() => {
      expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1);
    });
  });

  it('판정 중에 목록에서 그 줄이 사라져도 세션을 연다', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const rendered = renderScreen({ decisionGate: gate, workOrdersAfter: [] });

    await selectWorkOrder(rendered);
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());

    await rendered.queryClient.invalidateQueries({ queryKey: ['work-start', 'work-orders'] });
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
      ).not.toBeInTheDocument();
    });

    release();

    await waitFor(() => {
      expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1);
    });

    expect(await screen.findByText(t.result.started(WORK_ORDER.workOrderNo))).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/pop/production-result?workOrderId=${String(WORK_ORDER.workOrderId)}`,
      );
    });
  });

  it('409 면 상태가 바뀌었다고 말하고 목록을 다시 불러온다', async () => {
    const rendered = renderScreen({ startStatus: 409 });

    await selectWorkOrder(rendered);
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });

    const before = listUrls(rendered.recorded.urls).length;

    await rendered.user.click(startButton());

    expect(await screen.findByText(t.result.conflict)).toBeInTheDocument();
    await waitFor(() => {
      expect(listUrls(rendered.recorded.urls).length).toBeGreaterThan(before);
    });
  });
});

describe('P-02-01 작업 시작 — 홈 「다음 작업」에서 열 때', () => {
  const OTHER = {
    ...WORK_ORDER,
    workOrderId: 8199,
    workOrderNo: 'SYN-WO-0199',
    plannedEquipmentId: EQUIPMENT_ID + 1,
    plannedEquipmentCode: 'SYN-PRS-02',
  };

  it('넘겨받은 W/O 를 고른 채로 단말 설비 목록을 연다', async () => {
    const { recorded } = renderScreen({
      routeState: { workOrderId: WORK_ORDER.workOrderId, allEquipment: false },
    });

    expect(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('group', { name: t.selection.title })).toHaveTextContent(
      WORK_ORDER.workOrderNo,
    );
    expect(listUrls(recorded.urls)[0]).toContain(`plannedEquipmentId=${String(EQUIPMENT_ID)}`);
  });

  it('홈이 전체 설비로 보던 W/O 면 전체 설비 목록으로 연다', async () => {
    const { recorded } = renderScreen({
      allWorkOrders: [WORK_ORDER, OTHER],
      routeState: { workOrderId: OTHER.workOrderId, allEquipment: true },
    });

    expect(
      await screen.findByRole('button', { name: selectName(OTHER.workOrderNo) }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(listUrls(recorded.urls)[0]).not.toContain('plannedEquipmentId');
  });
});

describe('P-02-01 작업 시작 — 시작 뒤에는 늘 생산 작업으로(2026-12-11)', () => {
  const OPEN_SESSION = {
    workSessionId: 9801,
    workOrderId: WORK_ORDER.workOrderId,
    sessionNo: 1,
    terminalId: 9101,
    startedAt: '2026-09-02T08:10:00+09:00',
    statusCode: 'SYN_RUNNING',
  };
  const PRODUCTION = `/pop/production-result?workOrderId=${String(WORK_ORDER.workOrderId)}`;

  const pick = async (rendered: ReturnType<typeof renderScreen>) => {
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
  };

  it('[작업 이어하기] — 투입 기록이 없어도 생산 작업으로 간다', async () => {
    const rendered = renderScreen({ openSessions: [OPEN_SESSION] });

    await pick(rendered);
    await rendered.user.click(
      await screen.findByRole('button', { name: t.actions.continueToSession }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(PRODUCTION);
    });
    expect(
      rendered.recorded.urls.filter((url) =>
        String(url).includes('/production/material-consumptions'),
      ),
    ).toHaveLength(0);
  });
});

describe('같은 설비의 앞 작업지시가 마감되지 않았을 때', () => {
  const tp = t.previousWorkOrder;
  const PREVIOUS = {
    ...WORK_ORDER,
    workOrderId: 8099,
    workOrderNo: 'SYN-WO-0099',
    processId: PROCESS_ID,
    statusCode: 'IN_PROGRESS',
    plannedStartAt: '2026-09-01T20:00:00+09:00',
    progress: { goodQty: 500, varianceQty: 0, completionJudgmentCode: 'NORMAL' },
  };
  const NEXT = { ...WORK_ORDER, processId: PROCESS_ID };
  const CLOSER = { ...OPEN_PROCESS, canCloseWorkOrder: true, canInputResult: true };
  const paths = (bodies: { url: string }[]) => bodies.map((body) => decodeURIComponent(body.url));

  const pressStart = async (options: Parameters<typeof renderScreen>[0]) => {
    const rendered = renderScreen({
      workOrders: [NEXT],
      previousWorkOrders: [PREVIOUS],
      ...options,
    });
    await screen.findByRole('button', { name: selectName(NEXT.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(NEXT.workOrderNo) }),
    );
    await waitFor(() => expect(startButton()).toBeEnabled());
    await rendered.user.click(startButton());

    return rendered;
  };

  it('앞 작업지시를 마감하면 고른 작업이 이어서 시작되고 앞 작업지시의 남은 자재로 간다', async () => {
    const { user, recorded } = await pressStart({ processes: [CLOSER] });

    const dialog = await screen.findByRole('dialog', { name: tp.title(PREVIOUS.workOrderNo) });
    expect(sessionBodies(recorded.bodies)).toHaveLength(0);
    const confirm = within(dialog).getByRole('button', { name: tp.confirm });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);

    await waitFor(() => expect(sessionBodies(recorded.bodies)).toHaveLength(1));
    const sent = paths(recorded.bodies);
    expect(sent.indexOf('/production/work-orders/8099:close')).toBeGreaterThanOrEqual(0);
    expect(sent.indexOf('/production/work-orders/8099:close')).toBeLessThan(
      sent.indexOf('/production/work-sessions'),
    );
    expect(sessionBodies(recorded.bodies)[0]?.body).toMatchObject({
      workOrderId: NEXT.workOrderId,
    });
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('workOrderId=8099&step=leftover'),
    );
  });

  it('마감이 거절되면 시작하지 않고, 마감하지 않고 시작할 길을 준다', async () => {
    const { user, recorded } = await pressStart({ processes: [CLOSER], closeStatus: 409 });

    const dialog = await screen.findByRole('dialog', { name: tp.title(PREVIOUS.workOrderNo) });
    expect(within(dialog).queryByRole('button', { name: tp.startAnyway })).toBeNull();
    const confirm = within(dialog).getByRole('button', { name: tp.confirm });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    const startAnyway = await within(dialog).findByRole('button', { name: tp.startAnyway });
    expect(sessionBodies(recorded.bodies)).toHaveLength(0);
    await user.click(startAnyway);

    await waitFor(() => expect(sessionBodies(recorded.bodies)).toHaveLength(1));
  });

  it('마감 권한이 없는 단말은 알리기만 하고 시작할 수 있다', async () => {
    const { user, recorded } = await pressStart({});

    expect(await screen.findByText(tp.notAllowed(PREVIOUS.workOrderNo))).toBeVisible();
    await user.click(screen.getByRole('button', { name: tp.startAnyway }));

    await waitFor(() => expect(sessionBodies(recorded.bodies)).toHaveLength(1));
    expect(paths(recorded.bodies)).not.toContain('/production/work-orders/8099:close');
  });
});

describe('이 단말 범위 밖 작업지시를 시작할 때', () => {
  const OWN_LINE_ID = 71;
  const EQUIPMENTS = [
    {
      equipmentId: EQUIPMENT_ID,
      equipmentCode: 'SYN-PRS-01',
      equipmentName: '합성 프레스 1호기',
      productionLineId: OWN_LINE_ID,
    },
  ];
  const OTHER_EQUIPMENT = {
    ...WORK_ORDER,
    workOrderId: 8199,
    workOrderNo: 'SYN-WO-0199',
    plannedEquipmentId: EQUIPMENT_ID + 1,
    plannedEquipmentCode: 'SYN-PRS-02',
    plannedEquipmentName: '합성 프레스 2호기',
  };
  const { plannedEquipmentId: _planned, ...UNPLANNED } = WORK_ORDER;
  const OTHER_LINE = {
    ...UNPLANNED,
    workOrderId: 8198,
    workOrderNo: 'SYN-WO-0198',
    productionLineId: OWN_LINE_ID + 1,
  };
  const SAME_LINE = {
    ...UNPLANNED,
    workOrderId: 8197,
    workOrderNo: 'SYN-WO-0197',
    productionLineId: OWN_LINE_ID,
  };

  const pressStartOn = async (
    rendered: ReturnType<typeof renderScreen>,
    workOrderNo: string,
  ): Promise<void> => {
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await chooseEquipment(rendered.user, t.list.allOption);
    await rendered.user.click(await screen.findByRole('button', { name: selectName(workOrderNo) }));
    await waitFor(() => expect(startButton()).toBeEnabled());
    await rendered.user.click(startButton());
  };

  it('다른 설비에 계획된 작업지시는 확인 창을 거치고, 닫으면 시작하지 않는다', async () => {
    const rendered = renderScreen({
      allWorkOrders: [WORK_ORDER, OTHER_EQUIPMENT],
      equipments: EQUIPMENTS,
    });

    await pressStartOn(rendered, OTHER_EQUIPMENT.workOrderNo);

    const dialog = await screen.findByRole('dialog', { name: t.scopeWarning.titleEquipment });
    expect(
      within(dialog).getByText(t.scopeWarning.otherEquipment('합성 프레스 2호기 (SYN-PRS-02)'), {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(t.scopeWarning.question('합성 프레스 1호기 (SYN-PRS-01)')),
    ).toBeInTheDocument();

    await rendered.user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.dialog.close }),
    );
    expect(
      screen.queryByRole('dialog', { name: t.scopeWarning.titleEquipment }),
    ).not.toBeInTheDocument();
    expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(0);
  });

  it('확인 창에서 [작업 시작]을 누르면 시작한다', async () => {
    const rendered = renderScreen({
      allWorkOrders: [WORK_ORDER, OTHER_EQUIPMENT],
      equipments: EQUIPMENTS,
    });

    await pressStartOn(rendered, OTHER_EQUIPMENT.workOrderNo);
    const dialog = await screen.findByRole('dialog', { name: t.scopeWarning.titleEquipment });
    await rendered.user.click(within(dialog).getByRole('button', { name: t.scopeWarning.confirm }));

    await waitFor(() => expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1));
    expect(sessionBodies(rendered.recorded.bodies)[0]?.body).toEqual(
      expect.objectContaining({ workOrderId: OTHER_EQUIPMENT.workOrderId }),
    );
  });

  it('계획 설비가 비었고 생산라인이 다른 작업지시도 확인 창을 거친다', async () => {
    const rendered = renderScreen({
      allWorkOrders: [WORK_ORDER, OTHER_LINE],
      equipments: EQUIPMENTS,
    });

    await pressStartOn(rendered, OTHER_LINE.workOrderNo);

    const dialog = await screen.findByRole('dialog', { name: t.scopeWarning.titleLine });
    expect(
      within(dialog).getByText(t.scopeWarning.otherLine, { exact: false }),
    ).toBeInTheDocument();
    expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(0);
  });

  it('계획 설비가 비었어도 같은 생산라인이면 묻지 않고 시작한다', async () => {
    const rendered = renderScreen({
      allWorkOrders: [WORK_ORDER, SAME_LINE],
      equipments: EQUIPMENTS,
    });

    await pressStartOn(rendered, SAME_LINE.workOrderNo);

    await waitFor(() => expect(sessionBodies(rendered.recorded.bodies)).toHaveLength(1));
    expect(
      screen.queryByRole('dialog', { name: t.scopeWarning.titleLine }),
    ).not.toBeInTheDocument();
  });
});
