import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { applicationNote, deactivateAvailability } from './retire-actions';

const t = messages.workCalendar.retire;

describe('deactivateAvailability', () => {
  it('쓰고 있는 캘린더는 중지할 수 있다', () => {
    expect(deactivateAvailability({ isActive: true })).toEqual({ enabled: true, reason: null });
  });

  it('이미 중지된 캘린더는 잠그고 사유를 준다', () => {
    expect(deactivateAvailability({ isActive: false })).toEqual({
      enabled: false,
      reason: t.alreadyInactive,
    });
  });

  it('대상을 아직 모르면 잠근다', () => {
    expect(deactivateAvailability(null)).toEqual({ enabled: false, reason: t.targetUnknown });
  });
});

describe('applicationNote', () => {
  it('따르는 대상이 있으면 건수와 그 파급을 말한다', () => {
    expect(applicationNote(3)).toBe(t.applicationCount(3));
  });

  it('따르는 대상이 없으면 없다고 말한다', () => {
    expect(applicationNote(0)).toBe(t.applicationNone);
  });

  it('아직 모르면 모른다고 말한다', () => {
    expect(applicationNote(null)).toBe(t.applicationUnknown);
  });

  it('세 갈래가 서로 다른 말이다', () => {
    expect(new Set([applicationNote(3), applicationNote(0), applicationNote(null)]).size).toBe(3);
  });
});
