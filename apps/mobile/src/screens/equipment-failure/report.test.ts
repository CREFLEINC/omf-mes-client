import { describe, expect, it } from 'vitest';

import { MAX_PHOTOS, scanMissOf, toOutboxDraft, toPhotoDrafts, validateReport } from './report';

const report = {
  equipmentId: 7,
  symptom: '유압 누유 · 실린더 하부',
  occurrenceState: 'STOPPED' as const,
  stoppedAt: '14:20',
  notifyAssignee: true,
};

const OCCURRED_AT = '2026-09-01T14:31:00.000Z';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('보고를 낼 수 있는가', () => {
  it('설비·증상·발생 상태가 모두 있어야 낼 수 있다', () => {
    expect(validateReport(report).canSubmit).toBe(true);
  });

  it('설비를 안 골랐으면 못 낸다', () => {
    expect(validateReport({ ...report, equipmentId: undefined }).canSubmit).toBe(false);
  });

  it('발생 상태를 안 골랐으면 못 낸다', () => {
    expect(validateReport({ ...report, occurrenceState: undefined }).canSubmit).toBe(false);
  });

  it('증상이 비어 있으면 못 낸다', () => {
    const result = validateReport({ ...report, symptom: '   ' });

    expect(result.canSubmit).toBe(false);
    expect(result.symptomMissing).toBe(true);
  });

  it('짧다고 막지 않는다', () => {
    expect(validateReport({ ...report, symptom: '누유' }).canSubmit).toBe(true);
  });
});

describe('큐에 담을 모양', () => {
  it('계약이 정한 경로와 필드로 담는다', () => {
    const draft = toOutboxDraft(report, OCCURRED_AT, 'r-1', '900028');

    expect(draft.method).toBe('POST');
    expect(draft.path).toBe('/maintenance/breakdowns');
    expect(draft.body).toEqual({
      equipmentId: 7,
      symptom: '유압 누유 · 실린더 하부',
      occurrenceStateCode: 'STOPPED',
      stoppedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as unknown as string,
      reportedAt: OCCURRED_AT,
      notifyAssignee: true,
    });
  });

  it('담을 때의 사번을 함께 담는다', () => {
    expect(toOutboxDraft(report, OCCURRED_AT, 'r-1', '900028').workerNo).toBe('900028');
  });

  it('보고 시각은 단말 시계가 정한 값을 그대로 싣는다', () => {
    expect(toOutboxDraft(report, OCCURRED_AT, 'r-1', '900028').occurredAt).toBe(OCCURRED_AT);
  });

  it('담긴 것만으로 확정으로 보지 않는다', () => {
    expect(toOutboxDraft(report, OCCURRED_AT, 'r-1', '900028').confirmation).toBe('pending');
  });

  it('증상의 앞뒤 공백은 떼고 담는다', () => {
    const draft = toOutboxDraft({ ...report, symptom: '  누유  ' }, OCCURRED_AT, 'r-1', '900028');

    expect((draft.body as { symptom: string }).symptom).toBe('누유');
  });

  it('시각 칸의 시:분을 그날의 시각으로 만들어 담는다', () => {
    const draft = toOutboxDraft(
      { ...report, stoppedAt: '14:20' },
      '2026-09-01T14:31:00.000Z',
      'r-1',
      '900028',
    );
    const sent = (draft.body as { stoppedAt: string }).stoppedAt;

    expect(sent).not.toBe('14:20');
    expect(Number.isNaN(Date.parse(sent))).toBe(false);
    expect(new Date(sent).getHours()).toBe(14);
    expect(new Date(sent).getMinutes()).toBe(20);
  });

  it('보고보다 뒤인 정지 시각은 앞날로 본다', () => {
    const draft = toOutboxDraft(
      { ...report, stoppedAt: '23:50' },
      '2026-09-02T00:10:00.000Z',
      'r-1',
      '900028',
    );
    const sent = (draft.body as { stoppedAt: string }).stoppedAt;

    expect(new Date(sent).getTime()).toBeLessThan(Date.parse('2026-09-02T00:10:00.000Z'));
  });

  it('정지 시각을 모르면 비운 채로 담는다', () => {
    const draft = toOutboxDraft({ ...report, stoppedAt: null }, OCCURRED_AT, 'r-1', '900028');

    expect((draft.body as { stoppedAt: string | null }).stoppedAt).toBeNull();
  });

  it('멱등키가 계약이 요구하는 형식이다', () => {
    expect(toOutboxDraft(report, OCCURRED_AT, 'r-1', '900028').idempotencyKey).toMatch(UUID);
  });

  it('같은 설비라도 부를 때마다 다른 키다', () => {
    expect(toOutboxDraft(report, OCCURRED_AT, 'r-1', '900028').idempotencyKey).not.toEqual(
      toOutboxDraft(report, OCCURRED_AT, 'r-1', '900028').idempotencyKey,
    );
  });
});

describe('읽은 코드를 못 찾았다고 말할 수 있는가', () => {
  it('목록이 오는 동안에는 말하지 않는다', () => {
    expect(scanMissOf('PRS-01', false, undefined)).toBeNull();
  });

  it('목록이 왔는데 못 찾았으면 그 코드를 낸다', () => {
    expect(scanMissOf('PRS-01', true, undefined)).toBe('PRS-01');
  });

  it('그 코드로 골라졌으면 못 찾은 것이 아니다', () => {
    expect(scanMissOf('PRS-01', true, 'PRS-01')).toBeNull();
  });

  it('아직 쏘지 않았으면 말할 것이 없다', () => {
    expect(scanMissOf(null, true, undefined)).toBeNull();
  });
});

describe('사진을 본문에 딸린 건으로 담기', () => {
  const body = toOutboxDraft(report, OCCURRED_AT, 'r-1', '900028');
  const photo = (name: string) => ({
    fileName: name,
    mimeType: 'image/jpeg',
    data: 'AAAA',
    previewUrl: 'blob:x',
    byteLength: 10,
  });

  it('본문이 만들 식별자로 경로를 완성하게 담는다', () => {
    const [first] = toPhotoDrafts([photo('a.jpg')], body, OCCURRED_AT, 'r-1');

    expect(first?.path).toBe('/maintenance/breakdowns/:breakdownId/attachments');
    expect(first?.pathFrom).toEqual({
      entryId: 'r-1',
      field: 'breakdownId',
      token: ':breakdownId',
    });
  });

  it('사진마다 계약 형식의 다른 키를 준다', () => {
    const [first, second] = toPhotoDrafts(
      [photo('a.jpg'), photo('b.jpg')],
      body,
      OCCURRED_AT,
      'r-1',
    );

    expect(first?.idempotencyKey).toMatch(UUID);
    expect(second?.idempotencyKey).toMatch(UUID);
    expect(first?.idempotencyKey).not.toEqual(second?.idempotencyKey);
  });

  it('본문과 같은 묶음에 담는다', () => {
    const [first] = toPhotoDrafts([photo('a.jpg')], body, OCCURRED_AT, 'r-1');

    expect(first?.batchId).toBe(body.batchId);
  });

  it('사진도 본문과 같은 사번으로 담는다', () => {
    const [first] = toPhotoDrafts([photo('a.jpg')], body, OCCURRED_AT, 'r-1');

    expect(first?.workerNo).toBe(body.workerNo);
    expect(first?.workerNo).toBe('900028');
  });

  it('담긴 것만으로 붙었다고 하지 않는다', () => {
    const [first] = toPhotoDrafts([photo('a.jpg')], body, OCCURRED_AT, 'r-1');

    expect(first?.confirmation).toBe('pending');
  });

  it('파일을 몸이 아니라 파일 자리에 담는다', () => {
    const [first] = toPhotoDrafts([photo('a.jpg')], body, OCCURRED_AT, 'r-1');

    expect(first?.body).toBeNull();
    expect(first?.file).toEqual({ fileName: 'a.jpg', mimeType: 'image/jpeg', data: 'AAAA' });
  });

  it('사진이 없으면 담을 것도 없다', () => {
    expect(toPhotoDrafts([], body, OCCURRED_AT, 'r-1')).toEqual([]);
  });

  it('계약이 정한 한도가 셋이다', () => {
    expect(MAX_PHOTOS).toBe(3);
  });
});
