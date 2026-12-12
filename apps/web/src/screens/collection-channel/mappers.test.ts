import { describe, expect, it } from 'vitest';

import { emptyFormValues, formValuesFrom, toChannelCreate, toChannelUpdate } from './mappers';
import { makeChannel } from './fixtures';
import type { ChannelFormValues } from './types';

const form = (overrides: Partial<ChannelFormValues> = {}): ChannelFormValues => ({
  ...emptyFormValues(),
  channelKey: 'CYCLE_TIME',
  ...overrides,
});

describe('폼 채우기', () => {
  it('빈 폼은 아무 데도 이어져 있지 않다', () => {
    expect(emptyFormValues()).toEqual({
      channelKey: '',
      signalName: '',
      unitCode: '',
      inspectionItemId: null,
      itemId: null,
      processId: null,
    });
  });

  it('받아 온 채널로 폼을 채운다', () => {
    const values = formValuesFrom(
      makeChannel(7001, 'CYCLE_TIME', { signalName: '사이클 타임', unitCode: 'SEC' }),
    );

    expect(values).toEqual({
      channelKey: 'CYCLE_TIME',
      signalName: '사이클 타임',
      unitCode: 'SEC',
      inspectionItemId: null,
      itemId: null,
      processId: null,
    });
  });

  it('오지 않은 값은 빈 칸이 된다', () => {
    expect(formValuesFrom(makeChannel(7001, 'CYCLE_TIME'))).toEqual({
      channelKey: 'CYCLE_TIME',
      signalName: '',
      unitCode: '',
      inspectionItemId: null,
      itemId: null,
      processId: null,
    });
  });

  it('이어 둔 항목이 있으면 그것을 든다', () => {
    expect(
      formValuesFrom(makeChannel(7001, 'CYCLE_TIME', { inspectionItemId: 5001 })).inspectionItemId,
    ).toBe(5001);
  });
});

describe('등록 본문', () => {
  it('고른 설비에 매인다', () => {
    expect(toChannelCreate(form(), 3001).equipmentId).toBe(3001);
  });

  it('앞뒤 공백을 값으로 보내지 않는다', () => {
    const body = toChannelCreate(form({ channelKey: '  CYCLE_TIME  ' }), 3001);

    expect(body.channelKey).toBe('CYCLE_TIME');
  });

  it('빈 칸은 아예 싣지 않는다', () => {
    const body = toChannelCreate(form(), 3001);

    expect('signalName' in body).toBe(false);
    expect('unitCode' in body).toBe(false);
  });

  it('조건은 비어도 값으로 싣는다', () => {
    const body = toChannelCreate(form(), 3001);

    expect(body.itemId).toBeNull();
    expect(body.processId).toBeNull();
  });

  it('고른 조건을 그대로 싣는다', () => {
    const body = toChannelCreate(form({ itemId: 21, processId: 31 }), 3001);

    expect(body.itemId).toBe(21);
    expect(body.processId).toBe(31);
  });

  it('이어 두지 않은 채로 등록할 수 있다', () => {
    expect('inspectionItemId' in toChannelCreate(form(), 3001)).toBe(false);
  });

  it('창에서 이어 두었으면 처음부터 싣는다', () => {
    expect(toChannelCreate(form({ inspectionItemId: 5002 }), 3001).inspectionItemId).toBe(5002);
  });

  it('공백만 친 칸도 싣지 않는다', () => {
    const body = toChannelCreate(form({ signalName: '   ' }), 3001);

    expect('signalName' in body).toBe(false);
  });

  it('적은 값은 다듬어 싣는다', () => {
    const body = toChannelCreate(form({ signalName: ' 사이클 타임 ', unitCode: 'SEC' }), 3001);

    expect(body.signalName).toBe('사이클 타임');
    expect(body.unitCode).toBe('SEC');
  });
});

describe('수정 본문', () => {
  const current = { isActive: true };

  it('채널명을 싣지 않는다', () => {
    expect('channelKey' in toChannelUpdate(form(), current)).toBe(false);
  });

  it('조건을 폼에서 받아 싣는다', () => {
    const body = toChannelUpdate(form({ itemId: 22, processId: null }), current);

    expect(body.itemId).toBe(22);
    expect(body.processId).toBeNull();
  });

  it('창에서 이어 둔 검사 항목을 싣는다', () => {
    expect(toChannelUpdate(form({ inspectionItemId: 5001 }), current).inspectionItemId).toBe(5001);
  });

  it('끊었으면 그 사실을 값으로 싣는다', () => {
    expect(toChannelUpdate(form({ inspectionItemId: null }), current).inspectionItemId).toBeNull();
  });

  it('사용 여부를 그대로 되보낸다', () => {
    expect(toChannelUpdate(form(), { isActive: false }).isActive).toBe(false);
  });

  it('지운 신호명은 빈 문자열로 보낸다', () => {
    const body = toChannelUpdate(form({ signalName: '', unitCode: '' }), current);

    expect(body.signalName).toBe('');
  });

  it('비운 단위는 본문에서 뺀다', () => {
    const body = toChannelUpdate(form({ unitCode: '  ' }), current);

    expect('unitCode' in body).toBe(false);
    expect(toChannelUpdate(form({ unitCode: ' CELSIUS ' }), current).unitCode).toBe('CELSIUS');
  });

  it('적은 값은 다듬어 보낸다', () => {
    const body = toChannelUpdate(form({ signalName: ' 배럴 온도 ' }), current);

    expect(body.signalName).toBe('배럴 온도');
  });
});
