import { describe, expect, it } from 'vitest';

import {
  BOM_COMPONENT_FORM_FIELDS,
  componentToFormValues,
  isSameBomComponentValues,
  toBomComponentUpdate,
  type BomComponentFormValues,
} from './bom-component-mappers';
import { bomComponentFixtures } from './fixtures';

const values = (overrides: Partial<BomComponentFormValues> = {}): BomComponentFormValues => ({
  routingOperationId: '8002',
  actualUseProcessId: '3001',
  lotTraceRequired: true,
  backflushAllowed: true,
  ...overrides,
});

describe('componentToFormValues', () => {
  it('확장 열 넷만 폼으로 옮긴다', () => {
    expect(componentToFormValues(bomComponentFixtures[0]!)).toEqual({
      routingOperationId: '8002',
      actualUseProcessId: '3001',
      lotTraceRequired: true,
      backflushAllowed: true,
    });
  });

  it('널 공정을 빈 문자열로 모은다', () => {
    expect(componentToFormValues(bomComponentFixtures[1]!)).toEqual({
      routingOperationId: '',
      actualUseProcessId: '',
      lotTraceRequired: false,
      backflushAllowed: false,
    });
  });

  it('원본 열을 폼에 담지 않는다', () => {
    const form = componentToFormValues(bomComponentFixtures[0]!);

    for (const key of [
      'bomComponentId',
      'bomId',
      'componentItemId',
      'requiredQty',
      'uomId',
      'scrapRate',
      'isMandatory',
      'sequenceNo',
    ]) {
      expect(form).not.toHaveProperty(key);
    }
  });
});

describe('toBomComponentUpdate', () => {
  it('키 집합이 정확히 넷이다', () => {
    expect(Object.keys(toBomComponentUpdate(values())).sort()).toEqual([
      'actualUseProcessId',
      'backflushAllowed',
      'lotTraceRequired',
      'routingOperationId',
    ]);
  });

  it('고른 공정을 숫자로 싣는다', () => {
    expect(toBomComponentUpdate(values())).toEqual({
      routingOperationId: 8002,
      actualUseProcessId: 3001,
      lotTraceRequired: true,
      backflushAllowed: true,
    });
  });

  it('비운 공정을 널로 명시해 싣는다', () => {
    const body = toBomComponentUpdate(values({ routingOperationId: '', actualUseProcessId: '' }));

    expect(body.routingOperationId).toBeNull();
    expect(body.actualUseProcessId).toBeNull();
    expect(Object.keys(body)).toHaveLength(4);
  });

  it('꺼진 확장 표시를 거짓으로 싣는다', () => {
    const body = toBomComponentUpdate(values({ lotTraceRequired: false, backflushAllowed: false }));

    expect(body.lotTraceRequired).toBe(false);
    expect(body.backflushAllowed).toBe(false);
  });

  it('폼에 없는 키가 섞여 들어와도 본문에 실리지 않는다', () => {
    const polluted = { ...values(), requiredQty: 9999, sequenceNo: 42 } as BomComponentFormValues;

    expect(Object.keys(toBomComponentUpdate(polluted)).sort()).toEqual([
      'actualUseProcessId',
      'backflushAllowed',
      'lotTraceRequired',
      'routingOperationId',
    ]);
  });
});

describe('BOM_COMPONENT_FORM_FIELDS', () => {
  it('본문 키에서 실사용 공정만 뺀 집합이다', () => {
    expect([...BOM_COMPONENT_FORM_FIELDS].sort()).toEqual(
      Object.keys(toBomComponentUpdate(values()))
        .filter((key) => key !== 'actualUseProcessId')
        .sort(),
    );
  });
});

describe('isSameBomComponentValues', () => {
  it('같은 값이면 참이다', () => {
    expect(isSameBomComponentValues(values(), values())).toBe(true);
  });

  it.each([
    ['routingOperationId', values({ routingOperationId: '8001' })],
    ['actualUseProcessId', values({ actualUseProcessId: '' })],
    ['lotTraceRequired', values({ lotTraceRequired: false })],
    ['backflushAllowed', values({ backflushAllowed: false })],
  ])('%s 가 달라지면 거짓이다', (_field, next) => {
    expect(isSameBomComponentValues(values(), next)).toBe(false);
  });
});
