import { describe, expect, it } from 'vitest';

import { judgeCalibration } from './calibration-status';

const make = (overrides: Partial<Parameters<typeof judgeCalibration>[0]> = {}) => ({
  calibrationRequired: true,
  lastCalibrationDate: '2026-01-10',
  calibrationDueDate: '2026-08-25',
  ...overrides,
});

describe('judgeCalibration', () => {
  it('대상이 아니면 날짜를 보지 않는다', () => {
    expect(judgeCalibration(make({ calibrationRequired: false }), '2026-08-22')).toEqual({
      status: 'notRequired',
      days: null,
    });
    expect(
      judgeCalibration(
        make({ calibrationRequired: false, lastCalibrationDate: null, calibrationDueDate: null }),
        '2026-08-22',
      ).status,
    ).toBe('notRequired');
  });

  it.each([null, undefined, ''])('대상인데 검교정일이 %s 면 「아직 안 함」이다', (last) => {
    const judged = judgeCalibration(make({ lastCalibrationDate: last }), '2026-08-22');

    expect(judged.status).toBe('never');
    expect(judged.status).not.toBe('notRequired');
  });

  it('예정일이 오늘보다 뒤면 유효이고 남은 날을 함께 낸다', () => {
    expect(judgeCalibration(make({ calibrationDueDate: '2026-08-25' }), '2026-08-22')).toEqual({
      status: 'valid',
      days: 3,
    });
  });

  it('예정일이 오늘과 같으면 아직 유효하다', () => {
    expect(judgeCalibration(make({ calibrationDueDate: '2026-08-22' }), '2026-08-22')).toEqual({
      status: 'valid',
      days: 0,
    });
  });

  it('예정일이 오늘보다 앞이면 만료이고 지난 날을 함께 낸다', () => {
    expect(judgeCalibration(make({ calibrationDueDate: '2026-08-19' }), '2026-08-22')).toEqual({
      status: 'expired',
      days: 3,
    });
  });

  it('만료의 날수는 양수다', () => {
    expect(judgeCalibration(make({ calibrationDueDate: '2026-01-01' }), '2026-08-22').days).toBe(
      233,
    );
  });

  it.each([null, undefined, '', '알 수 없는 날짜'])(
    '검교정은 했는데 예정일이 %s 면 정상으로 그리지 않는다',
    (due) => {
      const judged = judgeCalibration(make({ calibrationDueDate: due }), '2026-08-22');

      expect(judged.status).not.toBe('valid');
      expect(judged.status).toBe('never');
    },
  );

  it('같은 입력에 오늘만 달라지면 판정이 뒤집힌다', () => {
    const gauge = make({ calibrationDueDate: '2026-08-22' });

    expect(judgeCalibration(gauge, '2026-08-22').status).toBe('valid');
    expect(judgeCalibration(gauge, '2026-08-23').status).toBe('expired');
  });

  it('해를 넘겨도 날수를 바르게 센다', () => {
    expect(judgeCalibration(make({ calibrationDueDate: '2027-01-01' }), '2026-12-31').days).toBe(1);
  });
});
