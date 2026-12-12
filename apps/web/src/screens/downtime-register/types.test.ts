import { describe, expect, it } from 'vitest';

import { describeSaveBlock, resolveSaveBlock } from './action-bar';
import { breakdown, downtime, ongoingDowntime } from './fixtures';
import { byStartedAtDesc, fromPending, startedOn } from './today-rows';
import { isOngoing, toDowntimeView } from '../../patterns/pop-ongoing-downtime';
import { toBreakdownView } from './types';

describe('toDowntimeView · isOngoing', () => {
  it('끝 시각이 있으면 진행 중이 아니다', () => {
    expect(isOngoing(toDowntimeView(downtime()))).toBe(false);
  });

  it('끝 시각이 비어 있으면 진행 중이다 — 별도 상태 값을 보지 않는다', () => {
    expect(isOngoing(toDowntimeView(ongoingDowntime()))).toBe(true);
  });

  it('칸 자체가 빠져 온 응답도 진행 중으로 읽는다', () => {
    const { endedAt: _endedAt, ...withoutField } = downtime();

    expect(isOngoing(toDowntimeView(withoutField))).toBe(true);
  });

  it('서버가 낸 길이를 그대로 옮긴다 — 화면이 다시 계산하지 않는다', () => {
    expect(toDowntimeView(downtime({ durationMinutes: 50 })).durationMinutes).toBe(50);
    expect(toDowntimeView(ongoingDowntime()).durationMinutes).toBeNull();
  });
});

describe('toBreakdownView', () => {
  it('정지 시각을 모르는 고장은 제안할 것이 없다', () => {
    expect(toBreakdownView(breakdown({ stoppedAt: null })).stoppedAt).toBeNull();
  });
});

describe('resolveSaveBlock', () => {
  const base = {
    workerNo: 'SAMPLE-1',
    equipmentId: 1,
    terminalId: 9001,
    gate: 'allowed' as const,
    hasOngoing: false,
  };

  it('전부 갖춰지면 막지 않는다', () => {
    expect(resolveSaveBlock(base)).toBeNull();
  });

  it('사번을 모르면 그것부터 말한다 — 쓰기가 서버에서 거부되는 사유다', () => {
    expect(resolveSaveBlock({ ...base, workerNo: null, equipmentId: null })).toBe('worker-missing');
  });

  it('설비를 모르는 이유가 단말인지 설비인지 가른다', () => {
    expect(resolveSaveBlock({ ...base, equipmentId: null })).toBe('equipment-missing');
    expect(resolveSaveBlock({ ...base, equipmentId: null, terminalId: null })).toBe(
      'gate-unidentified',
    );
  });

  it('게이팅을 판정하지 못한 것과 닫힌 것을 가른다', () => {
    expect(resolveSaveBlock({ ...base, gate: 'unavailable' })).toBe('gate-unavailable');
    expect(resolveSaveBlock({ ...base, gate: 'denied' })).toBe('gate-denied');
    expect(resolveSaveBlock({ ...base, gate: 'unidentified' })).toBe('gate-unidentified');
    expect(resolveSaveBlock({ ...base, gate: 'checking' })).toBe('gate-checking');
  });

  it('진행 중 구간이 있으면 새로 시작할 수 없다', () => {
    expect(resolveSaveBlock({ ...base, hasOngoing: true })).toBe('ongoing-exists');
  });
});

describe('today-rows', () => {
  it('아직 안 나간 건은 멱등키를 이름으로 쓴다 — 순번을 쓰면 앞 건이 나갈 때 이름이 밀린다', () => {
    const row = fromPending(
      'key-1',
      {
        equipmentId: 1,
        reasonCode: 'MOLD_CHANGE',
        startedAt: '2026-08-11T09:40:00+09:00',
      },
      new Map(),
    );

    expect(row.key).toBe('pending:key-1');
    expect(row.durationMinutes).toBeNull();
  });

  it('아직 서버에 닿지 않은 줄은 «받아 온 목록»에서 이름을 얻고, 없으면 코드를 그대로 보인다', () => {
    const names = new Map([['MOLD_CHANGE', '금형 교체']]);

    expect(
      fromPending(
        'k',
        {
          equipmentId: 1,
          reasonCode: 'MOLD_CHANGE',
          startedAt: '2026-08-11T09:40:00+09:00',
        },
        names,
      ).reasonLabel,
    ).toBe('금형 교체');

    expect(
      fromPending(
        'k',
        {
          equipmentId: 1,
          reasonCode: 'UNKNOWN_CODE',
          startedAt: '2026-08-11T09:40:00+09:00',
        },
        names,
      ).reasonLabel,
    ).toBe('UNKNOWN_CODE');
  });

  it('오늘 시작한 것만 남기고, 늦게 시작한 것이 위로 온다', () => {
    const rows = [
      {
        key: 'a',
        startedAt: '2026-08-11T09:40:00+09:00',
        endedAt: null,
        durationMinutes: null,
        reasonLabel: '',
        remarks: null,
      },
      {
        key: 'b',
        startedAt: '2026-08-11T13:05:00+09:00',
        endedAt: null,
        durationMinutes: null,
        reasonLabel: '',
        remarks: null,
      },
      {
        key: 'c',
        startedAt: '2026-08-10T13:05:00+09:00',
        endedAt: null,
        durationMinutes: null,
        reasonLabel: '',
        remarks: null,
      },
    ];

    const today = rows.filter((row) => startedOn(row, '2026-08-11')).sort(byStartedAtDesc);

    expect(today.map((row) => row.key)).toEqual(['b', 'a']);
  });
});

describe('막힌 사유가 문장으로 이어진다 (#1004)', () => {
  it('단말 미등록과 권한 없음이 서로 다른 문장이다', () => {
    const unidentified = describeSaveBlock('gate-unidentified');
    const denied = describeSaveBlock('gate-denied');

    expect(unidentified).toBeTruthy();
    expect(denied).toBeTruthy();
    expect(unidentified).not.toBe(denied);
  });

  it('사유마다 문장이 있다 — 빈 자리를 남기지 않는다', () => {
    const blocks = [
      'worker-missing',
      'equipment-missing',
      'gate-denied',
      'gate-unidentified',
      'gate-unavailable',
      'gate-checking',
      'ongoing-exists',
    ] as const;

    for (const block of blocks) {
      expect(describeSaveBlock(block)).toBeTruthy();
    }
  });
});
