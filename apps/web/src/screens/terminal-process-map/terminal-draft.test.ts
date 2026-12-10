import { describe, expect, it } from 'vitest';

import {
  EMPTY_TERMINAL,
  processRequired,
  toCreateBody,
  toUpdateBody,
  validateTerminal,
} from './terminal-draft';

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

  it('설비를 고른 POP 이 공정 없이 어디서든 사용도 아니면 공정이 필요하다', () => {
    expect(processRequired(pop, false, 0)).toBe(true);
  });

  it('공정이 있거나 · 어디서든 사용이거나 · 설비가 없거나 · 창고 POP 이거나 · POP 이 아니면 필요 없다', () => {
    expect(processRequired(pop, false, 1)).toBe(false);
    expect(processRequired(pop, true, 0)).toBe(false);
    expect(processRequired(filled, false, 0)).toBe(false);
    expect(processRequired({ ...pop, warehouse: '9' }, false, 0)).toBe(false);
    expect(processRequired({ ...pop, terminalTypeCode: 'MOBILE' }, false, 0)).toBe(false);
  });
});
