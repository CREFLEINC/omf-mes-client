import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { notificationFixture } from './fixtures';
import { toTargetLink } from './target-link';
import { toNotificationView } from './types';

const t = messages.notificationCenter;

const viewOf = (overrides: Parameters<typeof notificationFixture>[0] = {}) =>
  toNotificationView(notificationFixture(overrides));

const TITLE = '생산 실행';

const APPROVAL = { targetTypeCode: 'APPROVAL_REQUEST', targetId: 7201 } as const;

describe('toTargetLink — 대응표에 있는 유형', () => {
  it('결재 요청은 결재함의 그 건을 가리킨다', () => {
    expect(toTargetLink(viewOf(APPROVAL), TITLE)?.to).toBe('/approval/inbox?rq=7201');
  });

  it('검사 불합격(IQC) 알림은 입고 관리의 그 LOT 발주를 연다 — 입고 처리 창은 열지 않는다', () => {
    const view = viewOf({
      eventCode: 'IQC_INSPECTION_REJECTED',
      targetTypeCode: 'LOT',
      targetId: 55,
    });

    expect(toTargetLink(view, TITLE)?.to).toBe('/logistics/inbound-schedule?lot=55');
    expect(toTargetLink(view, TITLE)?.shortLabel).toBe(t.actions.targetActions.inboundSchedule);
  });

  it('Q20 「적치 대기」 알림(INBOUND_LOT)은 입고 관리의 그 입하 LOT 으로 간다', () => {
    const view = viewOf({
      eventCode: 'PUTAWAY_PENDING',
      targetTypeCode: 'INBOUND_LOT',
      targetId: 31,
    });

    expect(toTargetLink(view, TITLE)?.to).toBe('/logistics/inbound-schedule?inboundLot=31');
    expect(toTargetLink(view, TITLE)?.shortLabel).toBe(t.actions.targetActions.inboundSchedule);
  });

  it('005 이전 흐름 「적치 대기」(LOT 대상)는 그 LOT 의 발주로 간다', () => {
    const view = viewOf({ eventCode: 'PUTAWAY_PENDING', targetTypeCode: 'LOT', targetId: 56 });

    expect(toTargetLink(view, TITLE)?.to).toBe('/logistics/inbound-schedule?lot=56');
  });

  it('다른 알림의 LOT 대상은 여전히 열지 않는다', () => {
    expect(toTargetLink(viewOf({ targetTypeCode: 'LOT', targetId: 55 }), TITLE)).toBeNull();
  });

  it('번호가 주소에 그대로 실린다 — 다른 건이 열리면 안 된다', () => {
    expect(toTargetLink(viewOf({ ...APPROVAL, targetId: 7209 }), TITLE)?.to).toContain('rq=7209');
  });

  it('링크 이름이 카드 제목과 같은 글자를 든다', () => {
    const link = toTargetLink(viewOf({ ...APPROVAL, eventCode: 'SYN-EVENT-07' }), TITLE);

    expect(link?.label).toBe(t.actions.openTarget(TITLE, t.actions.targetActions.approval));
    expect(link?.label).not.toContain('SYN-EVENT-07');
  });

  it('제목이 원문이면 링크 이름도 원문을 든다', () => {
    expect(toTargetLink(viewOf(APPROVAL), 'SYN-EVENT-99')?.label).toBe(
      t.actions.openTarget('SYN-EVENT-99', t.actions.targetActions.approval),
    );
  });

  it('접근성 이름이 보이는 글자를 담는다', () => {
    const link = toTargetLink(viewOf(APPROVAL), TITLE);

    expect(link?.shortLabel).toBe(t.actions.targetActions.approval);
    expect(link?.label).toContain(t.actions.targetActions.approval);
  });
});

describe('toTargetLink — 열지 않는 갈래', () => {
  it('도착지가 없는 계약 유형에는 링크를 만들지 않는다', () => {
    for (const targetTypeCode of ['LOT', 'WORK_ORDER', 'NONCONFORMANCE'] as const) {
      expect(toTargetLink(viewOf({ targetTypeCode, targetId: 7201 }), TITLE)).toBeNull();
    }
  });

  it('모르는 코드에도 만들지 않는다', () => {
    expect(
      toTargetLink(viewOf({ targetTypeCode: 'SYN-UNKNOWN' as never, targetId: 7201 }), TITLE),
    ).toBeNull();
  });

  it('목이 채우는 자리표시 값에도 만들지 않는다', () => {
    expect(
      toTargetLink(viewOf({ targetTypeCode: 'string' as never, targetId: 7201 }), TITLE),
    ).toBeNull();
  });

  it('유형만 있으면 만들지 않는다', () => {
    expect(toTargetLink(viewOf({ targetTypeCode: 'APPROVAL_REQUEST' }), TITLE)).toBeNull();
  });

  it('번호만 있으면 만들지 않는다', () => {
    expect(toTargetLink(viewOf({ targetId: 7201 }), TITLE)).toBeNull();
  });

  it('둘 다 없으면 만들지 않는다', () => {
    expect(toTargetLink(viewOf(), TITLE)).toBeNull();
  });

  it('같은 번호라도 유형이 대응표에 있으면 열린다', () => {
    expect(toTargetLink(viewOf({ targetTypeCode: 'LOT', targetId: 7201 }), TITLE)).toBeNull();
    expect(toTargetLink(viewOf(APPROVAL), TITLE)).not.toBeNull();
  });
});
