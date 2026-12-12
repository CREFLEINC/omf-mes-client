import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { CALENDAR_FORM_FIELDS, validateCalendar } from './calendar-validation';
import type { CalendarFormValues } from './types';

const t = messages.workCalendar.validation;

const make = (overrides: Partial<CalendarFormValues> = {}): CalendarFormValues => ({
  calendarCode: 'CAL-A',
  calendarName: '2026 기본',
  ...overrides,
});

describe('validateCalendar', () => {
  it('빈 값이 없으면 오류가 없다', () => {
    expect(validateCalendar(make())).toEqual({});
  });

  it.each(['calendarCode', 'calendarName'] as const)('%s 가 비면 막는다', (field) => {
    expect(validateCalendar(make({ [field]: '' }))[field]).toBe(t.required);
  });

  it('코드가 공백뿐이면 다른 말로 짚는다', () => {
    expect(validateCalendar(make({ calendarCode: '   ' })).calendarCode).toBe(t.codeBlank);
    expect(t.codeBlank).not.toBe(t.required);
  });

  it('이름은 공백뿐이어도 「필수」다 — 이름은 다듬어 담는다', () => {
    expect(validateCalendar(make({ calendarName: '   ' })).calendarName).toBe(t.required);
  });
});

describe('CALENDAR_FORM_FIELDS', () => {
  it('폼 값의 이름과 정확히 같은 둘이다', () => {
    expect([...CALENDAR_FORM_FIELDS].sort()).toEqual(Object.keys(make()).sort());
  });
});
