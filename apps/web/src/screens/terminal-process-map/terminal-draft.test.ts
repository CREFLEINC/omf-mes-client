import { describe, expect, it } from 'vitest';

import {
  EMPTY_TERMINAL,
  equipmentNeedsProcess,
  processRequired,
  toCreateBody,
  toTerminalDraft,
  toUpdateBody,
  validateTerminal,
} from './terminal-draft';
import { toTerminalView } from './types';

const filled = {
  ...EMPTY_TERMINAL,
  terminalCode: 'FR002V2-POP-NEW',
  plant: '3',
  terminalTypeCode: 'POP',
};

describe('단말 운영 상태', () => {
  it('신규 등록에는 상태 입력을 요구하지 않고 계약 기본 RUNNING을 보낸다', () => {
    expect(validateTerminal(filled, true).statusCode).toBeUndefined();
    expect(toCreateBody({ ...filled, statusCode: 'READY' })).toEqual({
      terminalCode: 'FR002V2-POP-NEW',
      plantId: 3,
      terminalTypeCode: 'POP',
      statusCode: 'RUNNING',
      equipmentId: null,
    });
  });

  it('수정에서는 운영 상태를 반드시 입력하고 그대로 보낸다', () => {
    expect(validateTerminal(filled, false).statusCode).toBeDefined();
    expect(
      validateTerminal({ ...filled, statusCode: 'STOPPED' }, false).statusCode,
    ).toBeUndefined();
    expect(toUpdateBody({ ...filled, statusCode: 'STOPPED' }).statusCode).toBe('STOPPED');
  });
});

describe('설비를 고른 POP 의 사용 공정 (omf-all-around#490)', () => {
  const pop = { ...filled, equipment: '5' };

  it('설비를 고른 POP 은 공정이 없으면 막고, 어디서든 사용 가능한 단말이면 막지 않는다', () => {
    expect(processRequired(pop, false, 0)).toBe(true);
    expect(processRequired(pop, false, 1)).toBe(false);
    expect(processRequired(pop, true, 0)).toBe(false);
  });

  it('설비가 없거나 · 창고 POP 이거나 · POP 이 아니면 공정이 필요 없다', () => {
    expect(equipmentNeedsProcess(pop)).toBe(true);
    expect(equipmentNeedsProcess(filled)).toBe(false);
    expect(equipmentNeedsProcess({ ...pop, warehouse: '9' })).toBe(false);
    expect(equipmentNeedsProcess({ ...pop, terminalTypeCode: 'MOBILE' })).toBe(false);
  });
});

describe('단말 하나에 창고 여러 곳', () => {
  const source = {
    terminalId: 7,
    terminalCode: 'PDA-WH32-01',
    plantId: 3,
    terminalTypeCode: 'MOBILE',
    statusCode: 'RUNNING',
    isActive: true,
    isAnyProcess: false,
    warehouseId: 32,
    warehouseName: '부자재 창고',
  };
  const warehouses = [
    { warehouseId: 31, warehouseCode: 'WH31', warehouseName: '원자재', warehouseTypeCode: 'RAW' },
    { warehouseId: 32, warehouseCode: 'WH32', warehouseName: '부자재', warehouseTypeCode: 'RAW' },
  ];

  it('지정한 창고를 모두 보내고 기본 창고를 따로 알린다', () => {
    const draft = toTerminalDraft(toTerminalView({ ...source, warehouses }));

    expect(draft.warehouses.map((each) => each.label)).toEqual(['WH31 원자재', 'WH32 부자재']);
    expect(toUpdateBody(draft, true)).toMatchObject({ warehouseId: 32, warehouseIds: [31, 32] });
    expect(toCreateBody(draft, true)).toMatchObject({ warehouseId: 32, warehouseIds: [31, 32] });
  });

  it('창고를 모두 빼면 빈 목록을 보낸다', () => {
    const draft = {
      ...toTerminalDraft(toTerminalView({ ...source, warehouses })),
      warehouse: '',
      warehouses: [],
    };

    expect(toUpdateBody(draft, true)).toMatchObject({ warehouseId: null, warehouseIds: [] });
  });

  it('창고 여러 곳을 모르는 서버에는 지금처럼 창고 하나만 보낸다', () => {
    const draft = toTerminalDraft(toTerminalView(source));

    expect(draft.warehouses).toEqual([{ value: '32', label: '부자재 창고' }]);
    expect(toUpdateBody(draft)).not.toHaveProperty('warehouseIds');
    expect(toCreateBody(draft)).not.toHaveProperty('warehouseIds');
  });

  it('목록에 없는 창고가 기본이면 그 창고만 보낸다', () => {
    const draft = { ...toTerminalDraft(toTerminalView({ ...source, warehouses })), warehouse: '9' };

    expect(toUpdateBody(draft, true).warehouseIds).toEqual([9]);
  });
});
