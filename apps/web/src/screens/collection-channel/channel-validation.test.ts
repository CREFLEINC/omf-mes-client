import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { CHANNEL_FORM_FIELDS, validateChannel } from './channel-validation';
import { emptyFormValues } from './mappers';
import type { ChannelFormValues } from './types';

const t = messages.collectionChannel.validation;

const form = (overrides: Partial<ChannelFormValues> = {}): ChannelFormValues => ({
  ...emptyFormValues(),
  channelKey: 'CYCLE_TIME',
  ...overrides,
});

describe('채널 검증', () => {
  it('채널명이 있으면 통과한다', () => {
    expect(validateChannel(form())).toEqual({});
  });

  it('채널명이 비면 필수라고 말한다', () => {
    expect(validateChannel(form({ channelKey: '' })).channelKey).toBe(t.required);
  });

  it('공백만 친 채널명은 따로 짚는다', () => {
    expect(validateChannel(form({ channelKey: '   ' })).channelKey).toBe(t.channelKeyBlank);
  });

  it('신호 이름과 단위가 비어도 막지 않는다', () => {
    expect(validateChannel(form({ signalName: '', unitCode: '' }))).toEqual({});
  });

  it('중복을 화면이 판정하지 않는다', () => {
    expect(Object.keys(validateChannel(form({ channelKey: 'CYCLE_TIME' })))).toHaveLength(0);
  });
});

describe('인라인으로 낼 수 있는 칸', () => {
  it('창에 실제로 있는 칸들뿐이다', () => {
    expect([...CHANNEL_FORM_FIELDS]).toEqual([
      'channelKey',
      'signalName',
      'unitCode',
      'itemId',
      'processId',
    ]);
  });

  it('설비는 여기 없다 — 이 창에 고르는 칸이 없다', () => {
    expect(CHANNEL_FORM_FIELDS).not.toContain('equipmentId');
  });
});
