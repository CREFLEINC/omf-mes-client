import { describe, expect, it } from 'vitest';

import { TARGET_TYPES, targetTypeLabel, unassignedPlantCount } from './application-targets';
import { makeApplication } from './fixtures';

const labels = { plant: '공장', equipmentGroup: '설비 그룹' };

describe('unassignedPlantCount', () => {
  it('적용이 없는 공장을 센다', () => {
    expect(unassignedPlantCount(['11', '12'], [makeApplication({ targetId: 11 })])).toBe(1);
  });

  it('모두 지정돼 있으면 0 이다', () => {
    expect(
      unassignedPlantCount(
        ['11', '12'],
        [makeApplication({ targetId: 11 }), makeApplication({ targetId: 12 })],
      ),
    ).toBe(0);
  });

  it('다른 캘린더를 따르는 공장도 지정된 것으로 센다', () => {
    expect(
      unassignedPlantCount(
        ['11', '12'],
        [
          makeApplication({ targetId: 11, workCalendarId: 5001 }),
          makeApplication({ targetId: 12, workCalendarId: 5002 }),
        ],
      ),
    ).toBe(0);
  });

  it('설비 그룹 적용을 공장 지정으로 세지 않는다', () => {
    expect(
      unassignedPlantCount(
        ['11'],
        [makeApplication({ targetTypeCode: TARGET_TYPES.equipmentGroup, targetId: 11 })],
      ),
    ).toBe(1);
  });

  it('공장 목록이 비어 있으면 모른다', () => {
    expect(unassignedPlantCount([], [])).toBeNull();
  });

  it('적용이 하나도 없으면 전부 미지정이다', () => {
    expect(unassignedPlantCount(['11', '12', '13'], [])).toBe(3);
  });
});

describe('targetTypeLabel', () => {
  it('두 값을 사람 이름으로 푼다', () => {
    expect(targetTypeLabel(TARGET_TYPES.plant, labels)).toBe('공장');
    expect(targetTypeLabel(TARGET_TYPES.equipmentGroup, labels)).toBe('설비 그룹');
  });

  it('모르는 값은 코드를 그대로 보인다', () => {
    expect(targetTypeLabel('EQUIPMENT', labels)).toBe('EQUIPMENT');
  });
});
