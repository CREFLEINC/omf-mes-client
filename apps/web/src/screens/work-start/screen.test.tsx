import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setWorkerSession } from '../../patterns/worker-session';
import {
  EQUIPMENT_ID,
  IDENTITY,
  OPEN_PROCESS,
  PQC_REQUEST,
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
  it('이 공정의 행이 없으면 닫고 푸는 곳을 말한다', async () => {
    renderScreen({ processes: [{ processId: PROCESS_ID + 1, canStartWork: true }] });

    expect(await screen.findByText(t.blocked.denied)).toBeInTheDocument();
    expect(startButton()).toBeDisabled();
  });

  it('행은 있는데 canStartWork 가 응답에 없으면 닫는다', async () => {
    renderScreen({ processes: [{ processId: PROCESS_ID, processName: '합성 사출' }] });

    expect(await screen.findByText(t.blocked.denied)).toBeInTheDocument();
    expect(startButton()).toBeDisabled();
  });

  it('canStartWork 가 거짓이면 닫는다', async () => {
    renderScreen({ processes: [{ processId: PROCESS_ID, canStartWork: false }] });

    expect(await screen.findByText(t.blocked.denied)).toBeInTheDocument();
  });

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

  it.each([
    ['투입만', { canInputMaterial: true }],
    ['실적만', { canInputResult: true }],
  ])('%s 켠 단말은 시작 전 작업지시를 주소에 싣고 [작업 이어하기]를 막는다', async (_, flags) => {
    const { user } = renderScreen({
      processes: [{ processId: PROCESS_ID, ...flags }],
      workOrders: [{ ...WORK_ORDER, statusCode: 'RELEASED' }],
    });

    await pickWithWorker(user);

    expect(await screen.findByText(t.blocked.notStartedElsewhere)).toBeInTheDocument();
    expect(screen.queryByText(t.blocked.denied)).not.toBeInTheDocument();
    expect(continueButton()).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/pop/work-start?workOrderId=${String(WORK_ORDER.workOrderId)}`,
      );
    });
  });

  it.each([
    ['실적만', { canInputResult: true }, '/pop/production-result'],
    ['투입만', { canInputMaterial: true }, '/pop/material-input'],
  ])(
    '%s 켠 단말은 다른 단말이 시작한 작업지시를 경고 없이 [작업 이어하기]로 넘긴다',
    async (_, flags, path) => {
      const { user } = renderScreen({
        processes: [{ processId: PROCESS_ID, ...flags }],
        workOrders: [{ ...WORK_ORDER, statusCode: 'IN_PROGRESS' }],
        openSessions: [OTHER_TERMINAL_SESSION],
      });

      await pickWithWorker(user);

      await waitFor(() => {
        expect(continueButton()).toBeEnabled();
      });
      expect(screen.queryByText(t.blocked.denied)).not.toBeInTheDocument();
      expect(screen.queryByText(t.blocked.notStartedElsewhere)).not.toBeInTheDocument();

      await user.click(continueButton());

      expect(screen.getByTestId('location')).toHaveTextContent(
        `${path}?workOrderId=${String(WORK_ORDER.workOrderId)}`,
      );
    },
  );

  it('실적만 켠 단말은 중단된 작업지시를 막고 재개할 곳을 말한다', async () => {
    const { user } = renderScreen({
      processes: [{ processId: PROCESS_ID, canInputResult: true }],
      workOrders: [{ ...WORK_ORDER, statusCode: 'SUSPENDED' }],
      openSessions: [{ ...OTHER_TERMINAL_SESSION, statusCode: 'STOPPED' }],
    });

    await pickWithWorker(user);

    expect(await screen.findByText(t.blocked.heldElsewhere)).toBeInTheDocument();
    expect(continueButton()).toBeDisabled();
  });

  it('권한이 하나도 없는 단말은 작업지시를 골라도 권한 경고를 그대로 낸다', async () => {
    const { user } = renderScreen({
      processes: [{ processId: PROCESS_ID, canStartWork: false }],
      workOrders: [{ ...WORK_ORDER, statusCode: 'IN_PROGRESS' }],
      openSessions: [OTHER_TERMINAL_SESSION],
    });

    await pickWithWorker(user);

    expect(await screen.findByText(t.blocked.denied)).toBeInTheDocument();
    expect(startButton()).toBeDisabled();
  });

  it('작업을 시작할 수 있는 단말은 고른 W/O 를 주소에 싣지 않는다 — 시작 전에 단계 줄을 열지 않는다', async () => {
    const { user } = renderScreen();

    await user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    expect(await screen.findByRole('dialog', { name: t.worker.dialogTitle })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/pop\/work-start$/u);
  });

  it('조회가 실패하면 「확인할 수 없다」로 닫고 다시 시도 경로를 준다', async () => {
    renderScreen({ processesStatus: 500 });

    expect(await screen.findByText(t.blocked.unavailable)).toBeInTheDocument();
    expect(screen.queryByText(t.blocked.denied)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.blocked.retry })).toBeInTheDocument();
    expect(startButton()).toBeDisabled();
  });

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

  it('단말에 설비가 없으면 점검 창의 머리글도 W/O 의 계획 설비로 보인다', async () => {
    const rendered = renderScreen({
      terminal: { ...TERMINAL, equipmentId: null, equipmentCode: null, equipmentName: null },
      workOrders: [
        {
          ...WORK_ORDER,
          plannedEquipmentCode: 'SYN-PRS-09',
          plannedEquipmentName: '합성 프레스 9호기',
        },
      ],
      inspections: [],
    });

    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    await waitFor(() => expect(startButton()).toBeEnabled());
    await rendered.user.click(startButton());

    expect(
      await screen.findByText(
        messages.workPrecheckGate.header.equipmentLabel('SYN-PRS-09', '합성 프레스 9호기'),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(messages.workPrecheckGate.header.equipmentUnknown)).toBeNull();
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

  it('공정이 없거나 여럿이면 등록 실패가 아니라 공정 매핑을 사유로 말한다', async () => {
    renderScreen({ identity: { ...IDENTITY, processes: [] } });
    expect(await screen.findByText(t.blocked.processNone)).toBeInTheDocument();
  });

  describe('고른 W/O 의 공정으로 판정한다', () => {
    const MULTI = {
      ...IDENTITY,
      processes: [{ processId: PROCESS_ID }, { processId: PROCESS_ID + 1 }],
    };
    const pick = async (rendered: ReturnType<typeof renderScreen>) => {
      await enterWorkerNo(rendered.user, WORKER.workerNo);
      await rendered.user.click(
        await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
      );
    };

    it('공정이 여럿인 단말도 W/O 공정의 시작이 열려 있으면 시작이 열린다', async () => {
      const rendered = renderScreen({
        identity: MULTI,
        workOrders: [{ ...WORK_ORDER, processId: PROCESS_ID, processName: '합성 사출' }],
      });
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      expect(screen.queryByText(t.blocked.processMultiple)).not.toBeInTheDocument();

      await pick(rendered);

      await waitFor(() => expect(startButton()).toBeEnabled());
      expect(screen.queryByText(t.blocked.processMultiple)).not.toBeInTheDocument();
    });

    it('W/O 공정의 시작이 매핑되지 않았으면 그 공정 이름으로 막는다', async () => {
      const rendered = renderScreen({
        identity: MULTI,
        workOrders: [{ ...WORK_ORDER, processId: PROCESS_ID + 1, processName: '합성 조립' }],
      });

      await pick(rendered);

      expect(await screen.findByText(t.blocked.deniedProcess('합성 조립'))).toBeInTheDocument();
      expect(startButton()).toBeDisabled();
    });

    it('W/O 가 공정을 싣지 않는 서버면 단말 공정이 여럿일 때 판정할 수 없다고 말한다', async () => {
      const rendered = renderScreen({ identity: MULTI });

      await pick(rendered);

      expect(await screen.findByText(t.blocked.processMultiple)).toBeInTheDocument();
      expect(screen.queryByText(t.blocked.unidentified)).not.toBeInTheDocument();
      expect(startButton()).toBeDisabled();
    });
  });

  it('목록 위 설비 칸이 이 단말 설비를 보이고 단말 코드는 두지 않는다', async () => {
    renderScreen();
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });

    expect(equipmentSelect()).toHaveTextContent(TERMINAL.equipmentName);
    expect(
      screen.queryByTitle(messages.popChrome.header.terminalLabel(TERMINAL.terminalCode)),
    ).not.toBeInTheDocument();
  });

  it('설비가 매핑되지 않으면 설비 칸을 두지 않는다', async () => {
    renderScreen({
      terminal: { ...TERMINAL, equipmentId: null, equipmentCode: null, equipmentName: null },
    });
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });

    expect(screen.queryByRole('combobox', { name: t.list.equipmentLabel })).toBeNull();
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
  it('기본 목록은 이 설비와 open 축으로 선다', async () => {
    const { recorded } = renderScreen();

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });

    const [first] = listUrls(recorded.urls);
    expect(first).toContain('open=true');
    expect(first).toContain(`plannedEquipmentId=${String(EQUIPMENT_ID)}`);
    expect(first).toContain('includeUnplannedEquipment=true');
    expect(first).not.toContain('statusCode=');
  });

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

    it('팝업은 기본 설비, 전체 설비, 다른 설비 순서이고 줄은 「이름 (코드)」다', async () => {
      const { user, recorded } = renderScreen({ equipments: EQUIPMENTS });

      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      await user.click(equipmentSelect());
      const dialog = await screen.findByRole('dialog');
      await within(dialog).findByRole('option', { name: '합성 프레스 2호기 (SYN-PRS-02)' });

      expect(
        within(dialog)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual([
        t.list.defaultOption('합성 프레스 1호기 (SYN-PRS-01)'),
        t.list.allOption,
        '합성 프레스 2호기 (SYN-PRS-02)',
      ]);
      expect(within(dialog).getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
      const equipmentUrl = recorded.urls.find((url) => url.startsWith('/mdm/equipments')) ?? '';
      expect(equipmentUrl).toContain(`plantId=${String(TERMINAL.plantId)}`);
      expect(equipmentUrl).toContain('statusCode=IN_SERVICE');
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

    it('[기본 설비로]는 설비 선택 오른쪽에 붙고 설비 선택 자리는 바뀌지 않는다', async () => {
      const { user } = renderScreen();

      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      const row = equipmentSelect().closest('.ws-list-head') as HTMLElement;
      const placeOf = () =>
        [...row.children].findIndex((child) => child.contains(equipmentSelect()));
      const place = placeOf();
      expect(within(row).queryByRole('button', { name: t.list.resetToDefault })).toBeNull();

      await chooseEquipment(user, t.list.allOption);
      const reset = await screen.findByRole('button', { name: t.list.resetToDefault });

      expect(placeOf()).toBe(place);
      expect(row.lastElementChild).toBe(reset);
    });

    it('공장 설비를 받지 못하면 팝업은 기본 설비와 전체 설비만 보인다', async () => {
      const { user } = renderScreen({ equipmentsStatus: 401 });

      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      await user.click(equipmentSelect());
      const dialog = await screen.findByRole('dialog');

      await waitFor(() => {
        expect(within(dialog).getAllByRole('option')).toHaveLength(2);
      });
    });
  });

  it('화면 이름은 「작업지시 목록」이고 주 동작은 [작업 시작] 그대로다', async () => {
    renderScreen();

    expect(await screen.findByRole('main', { name: t.title })).toBeInTheDocument();
    expect(startButton()).toBeInTheDocument();
  });

  it('「선택한 작업지시」는 품목명과 상태를 제목으로, 지시 · 양품 · 잔량을 크게, W/O 번호와 설비는 아래에 보인다', async () => {
    const { user } = renderScreen({
      workOrders: [{ ...WORK_ORDER, statusCode: 'RELEASED', progress: { goodQty: 120 } }],
    });

    await enterWorkerNo(user, WORKER.workerNo);
    await user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    const selection = screen.getByRole('group', { name: t.selection.title });
    const head = selection.querySelector('.ws-sel-top') as HTMLElement;
    const info = selection.querySelector('.pu-kv') as HTMLElement;
    expect(within(head).queryByText(WORK_ORDER.workOrderNo)).toBeNull();
    expect(within(head).getByText(t.list.status.released)).toBeInTheDocument();
    expect(within(info).getByText(t.selection.workOrder).nextElementSibling).toHaveTextContent(
      WORK_ORDER.workOrderNo,
    );
    expect(
      [...selection.querySelectorAll('.ws-sel-qty dt')].map((label) => label.textContent),
    ).toEqual([t.list.orderLabel, t.list.goodLabel, t.selection.remaining]);
    const equipment = within(info).getByText(t.selection.equipment).nextElementSibling;
    expect(equipment).toHaveTextContent(`${TERMINAL.equipmentName} (SYN-PRS-01)`);
    expect(equipment).toHaveTextContent(t.selection.terminalEquipment);
    expect(within(head).queryByText(t.list.unassignedEquipmentBadge)).toBeNull();
  });

  it('설비 미지정 W/O 를 고르면 목록과 같이 「설비 미지정」을 달고, 설비 줄은 이 단말 설비로 작업함을 말한다', async () => {
    const { plannedEquipmentId: _id, ...unassigned } = WORK_ORDER;
    const { user } = renderScreen({ workOrders: [unassigned] });

    await enterWorkerNo(user, WORKER.workerNo);
    const card = await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    expect(within(card).getByText(t.list.unassignedEquipmentBadge)).toBeInTheDocument();
    await user.click(card);

    const selection = screen.getByRole('group', { name: t.selection.title });
    const head = selection.querySelector('.ws-sel-top') as HTMLElement;
    const info = selection.querySelector('.pu-kv') as HTMLElement;
    expect(within(head).getByText(t.list.unassignedEquipmentBadge)).toBeInTheDocument();
    const equipment = within(info).getByText(t.selection.equipment).nextElementSibling;
    expect(equipment).toHaveTextContent(TERMINAL.equipmentName);
    expect(equipment).toHaveTextContent(t.selection.terminalEquipment);
    expect(equipment).not.toHaveTextContent(t.selection.assignedEquipment);
  });

  describe('목록을 바꿀 때 고른 것', () => {
    const OTHER = {
      ...WORK_ORDER,
      workOrderId: 8199,
      workOrderNo: 'SYN-WO-0199',
      plannedEquipmentId: EQUIPMENT_ID + 1,
      plannedEquipmentCode: 'SYN-PRS-02',
    };
    const selectionNo = () =>
      within(screen.getByRole('group', { name: t.selection.title })).getByText(
        WORK_ORDER.workOrderNo,
      );

    it('두 목록에 다 있는 W/O 는 오가도 고른 채로 남는다', async () => {
      const { user } = renderScreen({ allWorkOrders: [WORK_ORDER, OTHER] });

      await enterWorkerNo(user, WORKER.workerNo);
      await user.click(
        await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
      );
      expect(selectionNo()).toBeInTheDocument();

      await chooseEquipment(user, t.list.allOption);
      await screen.findByRole('button', { name: selectName(OTHER.workOrderNo) });
      expect(
        screen.getByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
      ).toHaveAttribute('aria-pressed', 'true');
      expect(selectionNo()).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: t.list.resetToDefault }));
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: selectName(OTHER.workOrderNo) })).toBeNull();
      });
      expect(selectionNo()).toBeInTheDocument();
      expect(screen.queryByText(t.remaining.select)).toBeNull();
    });

    it('돌아온 목록에 없는 W/O 는 놓고 하단 바가 「작업지시를 고르세요」로 돌아간다', async () => {
      const { user } = renderScreen({ allWorkOrders: [WORK_ORDER, OTHER] });

      await enterWorkerNo(user, WORKER.workerNo);
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
      await chooseEquipment(user, t.list.allOption);
      await user.click(await screen.findByRole('button', { name: selectName(OTHER.workOrderNo) }));
      expect(screen.getByRole('group', { name: t.selection.title })).toHaveTextContent(
        OTHER.workOrderNo,
      );

      await user.click(screen.getByRole('button', { name: t.list.resetToDefault }));

      expect(await screen.findByText(t.remaining.select)).toBeInTheDocument();
      expect(
        within(screen.getByRole('group', { name: t.selection.title })).getByText(
          t.selection.emptyTitle,
        ),
      ).toBeInTheDocument();
      await chooseEquipment(user, t.list.allOption);
      expect(
        await screen.findByRole('button', { name: selectName(OTHER.workOrderNo) }),
      ).toHaveAttribute('aria-pressed', 'false');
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

  it('두 목록 모두 이 단말과 다른 계획 설비를 「설비 이름 (코드)」로 달고, 설비가 없으면 설비 미지정 칩을 단다', async () => {
    const { plannedEquipmentId: _ignored, ...withoutEquipment } = WORK_ORDER;
    const { user } = renderScreen({
      workOrders: [
        { ...withoutEquipment, workOrderId: 8102, workOrderNo: 'SYN-WO-0102' },
        {
          ...WORK_ORDER,
          plannedEquipmentId: TERMINAL.equipmentId + 1,
          plannedEquipmentCode: 'SYN-PRS-01',
          plannedEquipmentName: '합성 프레스 1호기',
        },
        { ...WORK_ORDER, workOrderId: 8103, workOrderNo: 'SYN-WO-0103' },
      ],
    });
    const equipmentPair = '합성 프레스 1호기 (SYN-PRS-01)';
    const card = (workOrderNo: string) =>
      screen.getByRole('button', { name: selectName(workOrderNo) });

    await screen.findByRole('button', { name: selectName('SYN-WO-0102') });
    expect(
      within(card('SYN-WO-0102')).getByText(t.list.unassignedEquipmentBadge),
    ).toBeInTheDocument();
    expect(card(WORK_ORDER.workOrderNo)).toHaveTextContent(equipmentPair);
    expect(
      within(card(WORK_ORDER.workOrderNo)).queryByText(t.list.unassignedEquipmentBadge),
    ).toBeNull();
    expect(card('SYN-WO-0103')).not.toHaveTextContent('SYN-PRS-01');

    await chooseEquipment(user, t.list.allOption);

    await waitFor(() => {
      expect(card(WORK_ORDER.workOrderNo)).toHaveTextContent(equipmentPair);
    });
    expect(within(card(WORK_ORDER.workOrderNo)).queryByText('SYN-PRS-01')).toBeNull();
  });

  it('설비 없는 단말의 목록에는 계획 설비를 단다', async () => {
    renderScreen({
      terminal: { ...TERMINAL, equipmentId: null, equipmentCode: null, equipmentName: null },
      workOrders: [{ ...WORK_ORDER, plannedEquipmentCode: 'SYN-PRS-01' }],
    });

    const card = await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    expect(within(card).getByText('SYN-PRS-01')).toBeInTheDocument();
  });

  it('설비를 못 받으면 기본 목록을 묻지 않고 사유를 보인다', async () => {
    const { recorded } = renderScreen({ terminalStatus: 500 });

    expect(await screen.findByText(t.list.equipmentUnknown)).toBeInTheDocument();
    expect(screen.queryByText(t.list.empty(TERMINAL.equipmentName))).not.toBeInTheDocument();
    expect(listUrls(recorded.urls)).toHaveLength(0);
  });

  it('빈 목록은 오류가 아니라 다음 행동과 함께 보인다', async () => {
    renderScreen({ workOrders: [] });

    expect(await screen.findByText(t.list.empty(TERMINAL.equipmentName))).toBeInTheDocument();
    expect(screen.queryByText(t.list.loadError)).not.toBeInTheDocument();
  });
});

describe('P-02-01 작업 시작 — 사번', () => {
  it('사번 없이 카드를 누르면 고르고 사번 입력 창을 연다', async () => {
    const { user } = renderScreen();

    const card = await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    expect(card).not.toHaveAttribute('aria-disabled', 'true');
    expect(await screen.findByText(t.remaining.worker)).toBeInTheDocument();

    await user.click(card);

    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('group', { name: t.selection.title })).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: t.worker.dialogTitle })).toBeInTheDocument();
  });

  it('창에서 사번을 확인하면 창이 닫히고 고른 W/O 그대로 시작이 열린다', async () => {
    const { user } = renderScreen();

    await user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    await enterWorkerNo(user, WORKER.workerNo);

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.worker.dialogTitle })).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    ).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
  });

  it('창을 취소하면 고른 것은 남고 사번을 입력하라고 말하며 시작은 잠긴다', async () => {
    const { user } = renderScreen();

    await user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.worker.dialogTitle });
    await user.click(within(dialog).getByRole('button', { name: t.worker.cancel }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.worker.dialogTitle })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('group', { name: t.selection.title })).toBeInTheDocument();
    expect(await screen.findByText(t.remaining.worker)).toBeInTheDocument();
    expect(startButton()).toBeDisabled();
  });

  it('미등록과 퇴사를 다른 문구로 가른다', async () => {
    const { user } = renderScreen({ workers: [] });

    await enterWorkerNo(user, WORKER.workerNo);

    expect(await screen.findByText(t.worker.unknown)).toBeInTheDocument();
  });

  it('퇴사한 사번은 「재직 중이 아니다」로 말한다', async () => {
    const { user } = renderScreen({ workers: [{ ...WORKER, isActive: false }] });

    await enterWorkerNo(user, WORKER.workerNo);

    expect(await screen.findByText(t.worker.inactive)).toBeInTheDocument();
  });
});

describe('P-02-01 작업 시작 — 사번 조회가 실패했을 때', () => {
  it('실패 문구와 함께 다시 시도할 경로를 준다', async () => {
    const { user } = renderScreen({ workersStatus: 500 });

    await enterWorkerNo(user, WORKER.workerNo);

    expect(await screen.findByText(t.worker.lookupFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.worker.retry })).toBeInTheDocument();
  });

  it('「다시 시도」가 실제로 다시 묻고, 이번에 성공하면 그 사번으로 선다', async () => {
    const { user } = renderScreen({ workersFailFirst: true });

    await enterWorkerNo(user, WORKER.workerNo);
    await user.click(await screen.findByRole('button', { name: t.worker.retry }));

    expect(
      await screen.findAllByText(
        messages.popChrome.header.workerLabel(WORKER.workerNo, WORKER.workerName),
      ),
    ).not.toHaveLength(0);
  });

  it('미등록 사번에는 「다시 시도」를 주지 않는다', async () => {
    const { user } = renderScreen({ workers: [] });

    await enterWorkerNo(user, WORKER.workerNo);

    expect(await screen.findByText(t.worker.unknown)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.worker.retry })).not.toBeInTheDocument();
  });
});

describe('P-02-01 작업 시작 — 사번을 바꿀 수 있는 자리인가', () => {
  it('단말 토큰이 사번을 들고 있으면 「다시 입력」을 주지 않는다', async () => {
    renderScreen({ identity: { ...IDENTITY, workerNo: WORKER.workerNo } });

    expect(
      await screen.findAllByText(messages.popChrome.header.workerLabel(WORKER.workerNo)),
    ).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: '다시 입력' })).not.toBeInTheDocument();
  });

  it('사번이 확인되면 사번 구획을 세우지 않는다', async () => {
    const { user } = renderScreen();

    await enterWorkerNo(user, WORKER.workerNo);
    await screen.findAllByText(
      messages.popChrome.header.workerLabel(WORKER.workerNo, WORKER.workerName),
    );

    expect(screen.queryByRole('button', { name: '다시 입력' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.worker.confirm })).not.toBeInTheDocument();
  });
});

describe('P-02-01 작업 시작 — 사번은 단말이 들고 있는 자리를 쓴다', () => {
  it('이미 지정된 사번이 있으면 키패드를 보이지 않고 그 사번으로 선다', async () => {
    setWorkerSession({
      worker: WORKER,
      assignedAt: '2026-09-02 09:00',
      isOtherPlant: false,
    } as never);

    renderScreen();

    expect(
      await screen.findAllByText(
        messages.popChrome.header.workerLabel(WORKER.workerNo, WORKER.workerName),
      ),
    ).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: t.worker.confirm })).not.toBeInTheDocument();
  });

  it('여기서 확인한 사번을 단말이 들고 간다', async () => {
    const first = renderScreen();

    await enterWorkerNo(first.user, WORKER.workerNo);
    await screen.findAllByText(
      messages.popChrome.header.workerLabel(WORKER.workerNo, WORKER.workerName),
    );

    first.unmount();
    renderScreen();

    expect(
      await screen.findAllByText(
        messages.popChrome.header.workerLabel(WORKER.workerNo, WORKER.workerName),
      ),
    ).not.toHaveLength(0);
  });

  it('사번이 없으면 키패드를 펼치지 않고 사번 입력 창을 여는 버튼을 세운다', async () => {
    const { user } = renderScreen();

    expect(screen.getByText(t.worker.empty)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1' })).not.toBeInTheDocument();
    expect(await screen.findByText(t.remaining.worker)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.worker.open }));
    const dialog = await screen.findByRole('dialog', { name: t.worker.dialogTitle });
    expect(within(dialog).getByRole('button', { name: t.worker.confirm })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '1' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '1' }).parentElement).toHaveClass(
      'worker-no-keypad',
    );
    await user.click(within(dialog).getByRole('button', { name: t.worker.cancel }));
    const group = screen.getByRole('group', { name: t.coWorkers.title });
    expect(within(group).getByRole('heading', { name: t.coWorkers.title })).toBeInTheDocument();
    expect(within(group).getAllByText(t.worker.fieldLabel)).toHaveLength(1);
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

  it('사번·지시·게이팅이 모두 서면 시작이 열린다', async () => {
    await openStart();

    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
  });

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

  it('시작이 실패하면 사유를 보인다', async () => {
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

    expect(await screen.findByText(t.result.startFailed)).toBeInTheDocument();
  });

  it('시작할 수 없는 상태로 거부되면 서버가 적은 까닭과 조치를 함께 보인다', async () => {
    const message =
      '작업을 시작할 수 없는 W/O 입니다 — 배포 전입니다. 관리웹에서 W/O 를 배포한 뒤 시작하세요.';
    const rendered = renderScreen({ startLockedMessage: message });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());

    expect(await screen.findByText(`${t.result.startFailed} ${message}`)).toBeInTheDocument();
  });

  it('충돌(409)은 상태가 바뀌었다고만 말한다', async () => {
    const rendered = renderScreen({ startStatus: 409 });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());

    expect(await screen.findByText(t.result.conflict)).toBeInTheDocument();
    expect(screen.queryByText(t.result.startFailed)).not.toBeInTheDocument();
  });

  it('시작하면 그 사실을 작업지시 번호와 함께 알린다', async () => {
    const { user } = await openStart();

    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await user.click(startButton());

    expect(await screen.findByText(t.result.started(WORK_ORDER.workOrderNo))).toBeInTheDocument();
  });

  it('열린 세션이 이미 있으면 새로 시작하지 않는다', async () => {
    const rendered = renderScreen({
      openSessions: [
        {
          workSessionId: 9801,
          workOrderId: WORK_ORDER.workOrderId,
          sessionNo: 1,
          terminalId: 9101,
          startedAt: '2026-09-02T08:10:00+09:00',
          statusCode: 'SYN_RUNNING',
        },
      ],
    });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    expect(await screen.findByText(t.remaining.continue)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.start })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.continueToSession })).toBeEnabled();
  });
});

describe('P-02-01 작업 시작 — 오프라인', () => {
  it('연결이 끊기면 거부하고 사유·다음 행동을 함께 보인다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    const rendered = renderScreen();

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);

    expect(await screen.findByText(t.blocked.offline)).toBeInTheDocument();
    expect(startButton()).toBeDisabled();
  });
});

describe('P-02-01 작업 시작 — 계획 밖 설비', () => {
  it('계획 설비가 다르면 경고하되 시작을 막지 않는다', async () => {
    const rendered = renderScreen({
      workOrders: [
        {
          ...WORK_ORDER,
          plannedEquipmentId: EQUIPMENT_ID + 7,
          plannedEquipmentCode: 'SYN-PRS-08',
          plannedEquipmentName: '합성 프레스 8호기',
        },
      ],
    });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    expect(
      await screen.findByText(t.selection.otherEquipment('합성 프레스 8호기 (SYN-PRS-08)')),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
  });

  it('계획 설비가 비어 있으면 경고하지 않는다', async () => {
    const { plannedEquipmentId: _ignored, ...withoutEquipment } = WORK_ORDER;
    const rendered = renderScreen({ workOrders: [withoutEquipment] });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    expect(screen.queryByText(/계획 설비는/)).not.toBeInTheDocument();
  });
});

describe('P-02-01 작업 시작 — 선택 확인의 긴급 표식', () => {
  const selectionPane = (): HTMLElement => screen.getByRole('group', { name: t.selection.title });

  it('긴급 지시를 고르면 선택 확인에도 긴급을 세운다', async () => {
    const rendered = renderScreen({
      workOrders: [{ ...WORK_ORDER, workOrderTypeCode: 'EMERGENCY' }],
    });

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    expect(await within(selectionPane()).findByText(t.list.emergencyBadge)).toBeInTheDocument();
  });

  it('긴급이 아닌 지시를 고르면 세우지 않는다', async () => {
    const rendered = renderScreen();

    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );

    await within(selectionPane()).findByText(new RegExp(WORK_ORDER.workOrderNo));
    expect(within(selectionPane()).queryByText(t.list.emergencyBadge)).not.toBeInTheDocument();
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

  it('진행 중인 세션이 있으면 그 작업으로 이어갈 길을 준다', async () => {
    const rendered = renderScreen({ openSessions: [OPEN_SESSION] });

    await selectWorkOrder(rendered);

    expect(await screen.findByText(t.remaining.continue)).toBeInTheDocument();

    await rendered.user.click(screen.getByRole('button', { name: t.actions.continueToSession }));

    expect(screen.getByTestId('location')).toHaveTextContent(
      `/pop/production-result?workOrderId=${String(WORK_ORDER.workOrderId)}`,
    );
  });

  it('실적 입력이 꺼지고 자재 투입이 켜진 단말은 자재 투입 화면으로 이어간다', async () => {
    const rendered = renderScreen({
      openSessions: [OPEN_SESSION],
      processes: [{ ...OPEN_PROCESS, canInputMaterial: true, canInputResult: false }],
    });

    await selectWorkOrder(rendered);
    await rendered.user.click(
      await screen.findByRole('button', { name: t.actions.continueToSession }),
    );

    expect(screen.getByTestId('location')).toHaveTextContent(
      `/pop/material-input?workOrderId=${String(WORK_ORDER.workOrderId)}`,
    );
  });

  it.each([
    ['실적 화면 권한이 없는', ['P-02-01', 'P-02-03'], '/pop/material-input'],
    ['투입 화면 권한이 없는', ['P-02-01', 'P-02-04'], '/pop/production-result'],
    ['두 화면 권한이 모두 있는', ['P-02-01', 'P-02-03', 'P-02-04'], '/pop/production-result'],
  ])(
    '두 기능이 모두 켜져도 %s 단말은 권한이 있는 화면으로 이어간다',
    async (_, screenCodes, path) => {
      const rendered = renderScreen({
        openSessions: [OPEN_SESSION],
        processes: [{ ...OPEN_PROCESS, canInputMaterial: true, canInputResult: true }],
        screenCodes,
      });

      await selectWorkOrder(rendered);
      await rendered.user.click(
        await screen.findByRole('button', { name: t.actions.continueToSession }),
      );

      expect(screen.getByTestId('location')).toHaveTextContent(
        `${path}?workOrderId=${String(WORK_ORDER.workOrderId)}`,
      );
    },
  );

  it('실적 화면 권한이 없는 단말은 작업을 시작해도 자재 투입 화면으로 간다', async () => {
    const rendered = renderScreen({
      processes: [{ ...OPEN_PROCESS, canInputMaterial: true, canInputResult: true }],
      screenCodes: ['P-02-01', 'P-02-03'],
    });

    await selectWorkOrder(rendered);
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/pop/material-input?workOrderId=${String(WORK_ORDER.workOrderId)}`,
      );
    });
  });

  it('실적 입력이 꺼지고 자재 투입이 켜진 단말은 작업을 시작하면 자재 투입 화면으로 간다', async () => {
    const rendered = renderScreen({
      processes: [{ ...OPEN_PROCESS, canInputMaterial: true, canInputResult: false }],
    });

    await selectWorkOrder(rendered);
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/pop/material-input?workOrderId=${String(WORK_ORDER.workOrderId)}`,
      );
    });
  });

  it('중단 중인 지시에는 이어가기를 세우지 않는다', async () => {
    const rendered = renderScreen({
      workOrders: [{ ...WORK_ORDER, statusCode: 'SUSPENDED' }],
      openSessions: [OPEN_SESSION],
    });

    await selectWorkOrder(rendered);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.actions.resume })).toBeEnabled();
    });
    expect(screen.getByText(t.remaining.resume)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t.actions.continueToSession }),
    ).not.toBeInTheDocument();
  });

  describe('중단됐지만 열린 세션이 없는 지시', () => {
    const HELD = { ...WORK_ORDER, statusCode: 'SUSPENDED' };
    const restartButton = () => screen.getByRole('button', { name: t.actions.restart });

    it('[작업 다시 시작]과 지금 상태를 보인다', async () => {
      const rendered = renderScreen({ workOrders: [HELD] });

      await selectWorkOrder(rendered);

      await waitFor(() => {
        expect(restartButton()).toBeEnabled();
      });
      expect(screen.getByText(t.remaining.restart)).toBeInTheDocument();
      expect(screen.queryByText(t.resume.sessionNotFound)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.actions.resume })).not.toBeInTheDocument();
    });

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

    it('그사이 다른 곳에서 세션이 열려 거절되면 서버 문구를 보이고 열린 세션을 다시 묻는다', async () => {
      const message =
        '이 MES W/O 에 이미 열린 작업 세션이 있습니다. 목록을 새로 고친 뒤 [재개] 또는 [작업 이어하기]로 그 세션을 이어 가세요 — 다른 단말의 세션이면 그 단말에서 재개·종료하거나 관리웹에서 강제 종료하세요.';
      const rendered = renderScreen({
        workOrders: [HELD],
        startOpenSessionMessage: message,
        openSessionsAfterConflict: [OPEN_SESSION],
      });

      await selectWorkOrder(rendered);
      await waitFor(() => {
        expect(restartButton()).toBeEnabled();
      });
      const asked = (): number =>
        rendered.recorded.urls.filter((url) => url.includes('/production/work-sessions?')).length;
      const askedBefore = asked();
      await rendered.user.click(restartButton());

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByText(t.result.conflict)).not.toBeInTheDocument();
      await waitFor(() => {
        expect(asked()).toBeGreaterThan(askedBefore);
      });

      expect(await screen.findByRole('button', { name: t.actions.resume })).toBeEnabled();
      expect(screen.getByText(message)).toBeInTheDocument();
    });

    it('한 W/O 의 다시 시작이 거절된 뒤 다른 W/O 를 다시 시작하는 점검 중에도, 돌아간 뒤에도 앞 거절 문구를 보이지 않는다', async () => {
      const message = '이 MES W/O 에 이미 열린 작업 세션이 있습니다.';
      const { plannedEquipmentId: _ignored, ...withoutEquipment } = HELD;
      const other = { ...HELD, workOrderId: WORK_ORDER.workOrderId + 1, workOrderNo: 'WO-OTHER-1' };
      const rendered = renderScreen({
        terminal: { ...TERMINAL, equipmentId: null, equipmentCode: null, equipmentName: null },
        workOrders: [withoutEquipment, other],
        startOpenSessionMessage: message,
        inspections: [],
      });

      await selectWorkOrder(rendered);
      await waitFor(() => {
        expect(restartButton()).toBeEnabled();
      });
      await rendered.user.click(restartButton());
      expect(await screen.findByText(message)).toBeInTheDocument();

      await rendered.user.click(
        screen.getByRole('button', { name: selectName(other.workOrderNo) }),
      );
      await waitFor(() => {
        expect(restartButton()).toBeEnabled();
      });
      await rendered.user.click(restartButton());

      const back = await screen.findByRole('button', {
        name: messages.workPrecheckGate.actions.back,
      });
      expect(screen.queryByText(message)).not.toBeInTheDocument();

      await rendered.user.click(back);
      await waitFor(() => {
        expect(restartButton()).toBeEnabled();
      });
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    });

    it('그사이 다른 단말이 먼저 다시 시작해 진행 중이 됐으면 서버 문구와 [작업 이어하기]가 선다', async () => {
      const message =
        '이 MES W/O 에 이미 열린 작업 세션이 있습니다. 목록을 새로 고친 뒤 [재개] 또는 [작업 이어하기]로 그 세션을 이어 가세요 — 다른 단말의 세션이면 그 단말에서 재개·종료하거나 관리웹에서 강제 종료하세요.';
      const rendered = renderScreen({
        workOrders: [HELD],
        workOrdersAfter: [{ ...WORK_ORDER, statusCode: 'IN_PROGRESS' }],
        startOpenSessionMessage: message,
        openSessionsAfterConflict: [{ ...OPEN_SESSION, terminalId: 9194 }],
      });

      await selectWorkOrder(rendered);
      await waitFor(() => {
        expect(restartButton()).toBeEnabled();
      });
      await rendered.user.click(restartButton());

      expect(
        await screen.findByRole('button', { name: t.actions.continueToSession }),
      ).toBeEnabled();
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.actions.start })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.actions.resume })).not.toBeInTheDocument();
    });

    it('지시 수량을 이미 채웠으면 「남은 일」이 마감 안내를 말하고 다시 시작은 막지 않는다', async () => {
      const rendered = renderScreen({
        workOrders: [{ ...HELD, progress: { goodQty: 500, achievementRate: 1 } }],
      });

      await selectWorkOrder(rendered);

      expect(await screen.findByText(t.closing.fulfilled)).toBeInTheDocument();
      expect(restartButton()).toBeEnabled();
    });

    it('열린 세션을 확인하는 동안은 재개와 다시 시작 어느 쪽으로도 이름 붙이지 않는다', async () => {
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const rendered = renderScreen({ workOrders: [HELD], openSessionsGate: gate });

      await selectWorkOrder(rendered);

      expect(await screen.findByRole('button', { name: t.actions.checking })).toBeDisabled();
      expect(screen.queryByRole('button', { name: t.actions.resume })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.actions.restart })).not.toBeInTheDocument();

      release();
      await waitFor(() => {
        expect(restartButton()).toBeEnabled();
      });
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

    it('재개가 거부되면 재개하지 못했다는 말과 서버가 적은 까닭을 함께 보인다', async () => {
      const message = '이미 종료된 작업 세션입니다. 작업을 계속하려면 작업 시작을 다시 하세요.';
      const rendered = renderScreen({
        workOrders: [{ ...WORK_ORDER, statusCode: 'SUSPENDED' }],
        openSessions: [OPEN_SESSION],
        resumeLockedMessage: message,
      });

      await selectWorkOrder(rendered);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.actions.resume })).toBeEnabled();
      });
      await rendered.user.click(screen.getByRole('button', { name: t.actions.resume }));

      expect(await screen.findByText(`${t.result.resumeFailed} ${message}`)).toBeInTheDocument();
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

describe('P-02-01 작업 시작 — 지시 수량을 채운 작업지시(#45)', () => {
  const FULFILLED = { ...WORK_ORDER, progress: { goodQty: 500, achievementRate: 1 } };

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

  it('지시 수량을 채운 지시를 고르면 마감이 남았다고 알린다', async () => {
    const rendered = renderScreen({ workOrders: [FULFILLED] });

    await selectWorkOrder(rendered);

    expect(await screen.findByText(t.closing.fulfilled)).toBeInTheDocument();
  });

  it('이 단말에서 마감할 수 있으면 생산 작업 화면에서 마감하라고 알린다', async () => {
    const rendered = renderScreen({
      workOrders: [FULFILLED],
      processes: [{ ...OPEN_PROCESS, canCloseWorkOrder: true }],
    });

    await selectWorkOrder(rendered);

    expect(
      await screen.findByText(t.closing.fulfilledHere(messages.productionResult.title)),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.closing.fulfilled)).not.toBeInTheDocument();
  });

  it('마감할 수 있는 단말에서 열린 세션까지 있으면 그 사실과 마감할 화면을 한 문장으로 말한다', async () => {
    const rendered = renderScreen({
      workOrders: [FULFILLED],
      openSessions: [OPEN_SESSION],
      processes: [{ ...OPEN_PROCESS, canCloseWorkOrder: true }],
    });

    await selectWorkOrder(rendered);

    expect(
      await screen.findByText(
        t.closing.fulfilledHereWithOpenSession(messages.productionResult.title),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.closing.fulfilledWithOpenSession)).not.toBeInTheDocument();
  });

  it('안내를 내면서도 시작을 막지 않는다', async () => {
    const rendered = renderScreen({ workOrders: [FULFILLED] });

    await selectWorkOrder(rendered);

    await screen.findByText(t.closing.fulfilled);
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
  });

  it('열린 세션까지 있으면 그 사실까지 한 문장으로 말하고 이어갈 길을 남긴다', async () => {
    const rendered = renderScreen({ workOrders: [FULFILLED], openSessions: [OPEN_SESSION] });

    await selectWorkOrder(rendered);

    expect(await screen.findByText(t.closing.fulfilledWithOpenSession)).toBeInTheDocument();
    expect(screen.queryByText(t.remaining.continue)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.continueToSession })).toBeInTheDocument();
  });

  it('지시 수량을 못 채웠으면 마감을 말하지 않는다', async () => {
    const rendered = renderScreen({
      workOrders: [{ ...WORK_ORDER, progress: { goodQty: 499, achievementRate: 0.998 } }],
    });

    await selectWorkOrder(rendered);

    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    expect(screen.queryByText(t.closing.fulfilled)).not.toBeInTheDocument();
  });

  it('막힘 사유가 있으면 마감 안내가 그 사유를 덮지 않는다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    const rendered = renderScreen({ workOrders: [FULFILLED] });

    await selectWorkOrder(rendered);

    const reason = await screen.findByText(t.blocked.offline);
    expect(startButton()).toHaveAttribute('aria-describedby', reason.closest('[id]')?.id);
    expect(screen.getByText(t.closing.fulfilled)).toBeInTheDocument();
  });
});

describe('P-02-01 작업 시작 — 진행 중인 작업지시(omf-all-around#42)', () => {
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

  it('진행 중 안내는 경고 띠가 아니라 주 동작의 설명으로 선다', async () => {
    const rendered = renderScreen({ openSessions: [OPEN_SESSION] });

    await selectWorkOrder(rendered);

    const line = await screen.findByText(t.remaining.continue);

    expect(line.closest('[role="alert"]')).toBeNull();
    expect(screen.getByRole('button', { name: t.actions.continueToSession })).toHaveAttribute(
      'aria-describedby',
      line.id,
    );
  });

  it('작업자가 풀어야 할 막힘은 안내 줄이 말하고 주 동작에 이어진다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    const rendered = renderScreen({ openSessions: [OPEN_SESSION] });

    await selectWorkOrder(rendered);

    const line = (await screen.findByText(t.blocked.offline)).closest('[id]') as HTMLElement;

    expect(startButton()).toBeDisabled();
    expect(startButton()).toHaveAttribute('aria-describedby', line.id);
  });

  it('진행 중인 세션이 있어도 다른 작업 화면으로 가는 버튼을 늘어놓지 않는다', async () => {
    const rendered = renderScreen({ openSessions: [OPEN_SESSION], pendingPqc: [PQC_REQUEST] });

    await selectWorkOrder(rendered);

    expect(
      await screen.findByRole('button', { name: t.actions.continueToSession }),
    ).toBeInTheDocument();
    for (const label of ['작업 중단', '부품 교체', '포장 작업', 'PQC 검사']) {
      expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
    }
  });
});

describe('P-02-01 작업 시작 — 사번 입력 창의 키보드와 스캐너 입력', () => {
  it('칸에 치고 Enter 를 누르면 확인하고, 창이 닫히며 작업자가 선다', async () => {
    const { user } = renderScreen();

    await user.click(screen.getByRole('button', { name: t.worker.open }));
    const dialog = await screen.findByRole('dialog', { name: t.worker.dialogTitle });
    const field = within(dialog).getByLabelText(t.worker.fieldLabel);
    await waitFor(() => {
      expect(field).toHaveFocus();
    });

    await user.type(field, `${WORKER.workerNo}{Enter}`);

    expect(
      await screen.findAllByText(
        messages.popChrome.header.workerLabel(WORKER.workerNo, WORKER.workerName),
      ),
    ).not.toHaveLength(0);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.worker.dialogTitle })).not.toBeInTheDocument();
    });
  });

  it('숫자가 아닌 글자는 받지 않는다', async () => {
    const { user } = renderScreen();

    await user.click(screen.getByRole('button', { name: t.worker.open }));
    const dialog = await screen.findByRole('dialog', { name: t.worker.dialogTitle });
    const field = within(dialog).getByLabelText(t.worker.fieldLabel);

    await user.type(field, '33a9-1');

    expect(field).toHaveValue('3391');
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

  it('넘겨받은 W/O 가 첫 목록에 없으면 고르지 않은 채로 둔다 — 뒤에 나타나도 저절로 고르지 않는다', async () => {
    const { user } = renderScreen({
      allWorkOrders: [WORK_ORDER, OTHER],
      routeState: { workOrderId: OTHER.workOrderId, allEquipment: false },
    });

    expect(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(screen.getByRole('group', { name: t.selection.title })).getByText(
        t.selection.emptyTitle,
      ),
    ).toBeInTheDocument();

    await chooseEquipment(user, t.list.allOption);
    expect(
      await screen.findByRole('button', { name: selectName(OTHER.workOrderNo) }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('모양이 다른 이동 상태는 무시한다', async () => {
    renderScreen({ routeState: { workOrderId: 'x' } });

    expect(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    ).toHaveAttribute('aria-pressed', 'false');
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

  it('[작업 시작] — 투입 기록이 없어도 생산 작업으로 간다', async () => {
    const rendered = renderScreen();

    await pick(rendered);
    await waitFor(() => {
      expect(startButton()).toBeEnabled();
    });
    await rendered.user.click(startButton());

    expect(await screen.findByText(t.result.started(WORK_ORDER.workOrderNo))).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(PRODUCTION);
    });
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

describe('P-02-01 작업 시작 — 선택한 작업지시의 작업 줄', () => {
  const w = messages.popUniform.workState;
  const pane = (): HTMLElement => screen.getByRole('group', { name: t.selection.title });
  const pick = async (rendered: ReturnType<typeof renderScreen>) => {
    await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) });
    await enterWorkerNo(rendered.user, WORKER.workerNo);
    await rendered.user.click(
      await screen.findByRole('button', { name: selectName(WORK_ORDER.workOrderNo) }),
    );
  };

  it('다른 단말이 시작한 작업이면 그 단말과 시작 시각을 적는다', async () => {
    const rendered = renderScreen({
      workOrders: [{ ...WORK_ORDER, statusCode: 'IN_PROGRESS' }],
      openSessions: [
        {
          workSessionId: 9821,
          workOrderId: WORK_ORDER.workOrderId,
          sessionNo: 1,
          terminalId: 9101,
          terminalCode: 'SYN-POP-FRONT',
          startedAt: '2026-09-02T09:12:00+07:00',
          statusCode: 'RUNNING',
        },
      ],
    });

    await pick(rendered);

    expect(await within(pane()).findByText(w.running)).toBeInTheDocument();
    expect(pane()).toHaveTextContent(`SYN-POP-FRONT ${w.startedAt('09-02 09:12')}`);
  });

  it('미착수 작업지시에 진행 중인 작업이 없으면 시작 전으로 적는다', async () => {
    const rendered = renderScreen({ workOrders: [{ ...WORK_ORDER, statusCode: 'RELEASED' }] });

    await pick(rendered);

    expect(await within(pane()).findByText(w.notStarted)).toBeInTheDocument();
  });

  it('미착수가 아닌 작업지시에 진행 중인 작업이 없으면 없다고 적는다', async () => {
    const rendered = renderScreen({ workOrders: [{ ...WORK_ORDER, statusCode: 'IN_PROGRESS' }] });

    await pick(rendered);

    expect(await within(pane()).findByText(w.none)).toBeInTheDocument();
  });
});
