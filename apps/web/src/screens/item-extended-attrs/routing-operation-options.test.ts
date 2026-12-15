import type { components } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { toRoutingOperationOptions } from './routing-operation-options';

type RoutingOperation = components['schemas']['RoutingOperation'];

const operation = (overrides: Partial<RoutingOperation> = {}): RoutingOperation => ({
  routingOperationId: 8001,
  routingId: 9001,
  operationSeq: 10,
  processId: 3001,
  operationName: '합성 공정 A',
  mesManaged: true,
  materialInputManaged: false,
  productionResultManaged: true,
  inspectionManaged: false,
  isOutsourced: false,
  outputLotRequired: false,
  equipmentRequired: false,
  moldRequired: false,
  standardCycleTimeSec: null,
  standardYieldRate: null,
  ...overrides,
});

describe('toRoutingOperationOptions', () => {
  it('Rev가 없으면 선택지도 없다', () => {
    expect(toRoutingOperationOptions([])).toMatchObject({ entries: [], incomplete: false });
  });

  it('Rev 하나의 공정을 위치 번호와 함께 낸다', () => {
    const options = toRoutingOperationOptions([
      {
        routingVersion: 3,
        operations: [
          operation({ routingOperationId: 8001, operationName: '합성 공정 A' }),
          operation({ routingOperationId: 8002, operationName: '합성 공정 B' }),
        ],
      },
    ]);

    expect(options.entries.map((entry) => entry.label)).toEqual([
      'Rev 3 · 1. 합성 공정 A',
      'Rev 3 · 2. 합성 공정 B',
    ]);
    expect(options.entries.map((entry) => entry.value)).toEqual(['8001', '8002']);
  });

  it('Rev 여럿의 공정을 모두 담는다', () => {
    const options = toRoutingOperationOptions([
      { routingVersion: 3, operations: [operation({ routingOperationId: 8001 })] },
      { routingVersion: 2, operations: [operation({ routingOperationId: 8002 })] },
      { routingVersion: 1, operations: [operation({ routingOperationId: 8003 })] },
    ]);

    expect(options.entries).toHaveLength(3);
    expect(options.entries.map((entry) => entry.value)).toEqual(['8001', '8002', '8003']);
  });

  it('받은 Rev 순서를 바꾸지 않는다', () => {
    const options = toRoutingOperationOptions([
      { routingVersion: 1, operations: [operation({ routingOperationId: 8003 })] },
      { routingVersion: 3, operations: [operation({ routingOperationId: 8001 })] },
    ]);

    expect(options.entries.map((entry) => entry.label)).toEqual([
      'Rev 1 · 1. 합성 공정 A',
      'Rev 3 · 1. 합성 공정 A',
    ]);
  });

  it('위치 번호를 Rev마다 1부터 다시 센다', () => {
    const options = toRoutingOperationOptions([
      {
        routingVersion: 2,
        operations: [
          operation({ routingOperationId: 8001 }),
          operation({ routingOperationId: 8002 }),
        ],
      },
      { routingVersion: 1, operations: [operation({ routingOperationId: 8003 })] },
    ]);

    expect(options.entries[2]?.label).toBe('Rev 1 · 1. 합성 공정 A');
  });

  it('서버 채번 순서 값을 라벨에 담지 않는다', () => {
    const options = toRoutingOperationOptions([
      { routingVersion: 1, operations: [operation({ operationSeq: 70 })] },
    ]);

    expect(options.entries[0]?.label).toBe('Rev 1 · 1. 합성 공정 A');
    expect(options.entries[0]?.label).not.toContain('70');
  });

  it('MES 관리를 끈 공정은 고를 수 없는 선택지로 둔다', () => {
    const options = toRoutingOperationOptions([
      {
        routingVersion: 1,
        operations: [
          operation({ routingOperationId: 8001, mesManaged: false }),
          operation({ routingOperationId: 8002, mesManaged: true }),
        ],
      },
    ]);

    expect(options.entries.map((entry) => [entry.value, entry.isActive])).toEqual([
      ['8001', false],
      ['8002', true],
    ]);
  });

  it('받지 못한 Rev가 있으면 불완전으로 표시한다', () => {
    const options = toRoutingOperationOptions([
      { routingVersion: 2, operations: [operation({ routingOperationId: 8001 })] },
      { routingVersion: 1, operations: null },
    ]);

    expect(options.entries).toHaveLength(1);
    expect(options.incomplete).toBe(true);
  });

  it('공정이 없는 Rev는 불완전이 아니다', () => {
    const options = toRoutingOperationOptions([
      { routingVersion: 2, operations: [] },
      { routingVersion: 1, operations: [operation()] },
    ]);

    expect(options.entries).toHaveLength(1);
    expect(options.incomplete).toBe(false);
  });

  it('공정 라인마다 그 줄의 공정을 짝지어 둔다', () => {
    const options = toRoutingOperationOptions([
      {
        routingVersion: 2,
        operations: [
          operation({ routingOperationId: 8001, processId: 3001 }),
          operation({ routingOperationId: 8002, processId: 3002 }),
        ],
      },
    ]);

    expect(options.processByOperation.get('8001')).toBe('3001');
    expect(options.processByOperation.get('8002')).toBe('3002');
  });
});
