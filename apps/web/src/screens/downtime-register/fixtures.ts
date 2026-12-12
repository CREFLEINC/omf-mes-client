import type { components } from '@omf-mes/api-client';

type Downtime = components['schemas']['Downtime'];
type Breakdown = components['schemas']['Breakdown'];

export const EQUIPMENT_ID = 5101;
export const EQUIPMENT_CODE = 'SAMPLE-PRS-01';
export const WORKER_NO = 'SAMPLE-3391';
export const TERMINAL_ID = 5401;
export const PROCESS_ID = 5402;

export const TODAY = '2026-08-11';

export const at = (time: string, day: string = TODAY): string => `${day}T${time}:00+07:00`;

export const downtime = (overrides: Partial<Downtime> = {}): Downtime => ({
  downtimeId: 5201,
  equipmentId: EQUIPMENT_ID,
  reasonCode: 'MOLD_CHANGE',
  reasonName: '금형 교체',
  startedAt: at('09:40'),
  endedAt: at('10:30'),
  durationMinutes: 50,
  recordedByWorkerNo: WORKER_NO,
  ...overrides,
});

export const ongoingDowntime = (overrides: Partial<Downtime> = {}): Downtime => {
  const { endedAt: _endedAt, durationMinutes: _durationMinutes, ...rest } = downtime(overrides);

  return { ...rest, endedAt: null, durationMinutes: null };
};

export const breakdown = (overrides: Partial<Breakdown> = {}): Breakdown => ({
  breakdownId: 5301,
  breakdownNo: 'SAMPLE-MLF-0088',
  equipmentId: EQUIPMENT_ID,
  symptom: '합성 증상',
  occurrenceStateCode: 'STOPPED',
  stoppedAt: at('14:20'),
  reportedAt: at('14:25'),
  reporterWorkerNo: WORKER_NO,
  statusCode: 'RECEIVED',
  ...overrides,
});
