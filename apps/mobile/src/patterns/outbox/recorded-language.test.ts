import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import type { OutboxEntry } from './queue';
import { entryInActiveLanguage } from './recorded-language';

const entry = (overrides: Partial<OutboxEntry>): OutboxEntry => ({
  id: 'e-1',
  label: '자재 출고',
  idempotencyKey: 'key-1',
  method: 'POST',
  path: '/x',
  body: {},
  occurredAt: '2027-01-01T06:19:00.000Z',
  confirmation: 'pending',
  ...overrides,
});

afterEach(() => {
  setLocale('ko');
});

describe('다른 언어로 저장된 기록', () => {
  it.each([
    ['자재 출고', 'PK-20270102-0001 대차 12대', 'Xuất kho vật tư', 'PK-20270102-0001 12 xe đẩy'],
    ['자재 출고', 'PK-20270102-0001 소포장 3개', 'Xuất kho vật tư', 'PK-20270102-0001 3 gói nhỏ'],
    ['자재 입고', 'GI-20270101-0026 4건', 'Nhập kho vật tư', 'GI-20270101-0026 4 mục'],
    ['적치 완료', 'L-1 외 2건 → WH20', 'Xong cất hàng', 'L-1 và 2 mục khác → WH20'],
    ['적치 완료', '3개 → WH20', 'Xong cất hàng', '3 LOT → WH20'],
  ])('%s %s 를 베트남어로 바꾸고 다시 한국어로 되돌린다', (koLabel, koSummary, label, summary) => {
    setLocale('vi');
    const shown = entryInActiveLanguage(entry({ label: koLabel, summary: koSummary }));
    expect(shown).toMatchObject({ label, summary });

    setLocale('ko');
    expect(entryInActiveLanguage(shown)).toMatchObject({ label: koLabel, summary: koSummary });
  });

  it('예전에 한국어로만 저장하던 입하 기록의 이름도 현재 언어로 바꾼다', () => {
    const former = entry({ label: '입하 등록(박스 받기)' });

    expect(entryInActiveLanguage(former).label).toBe('자재 입하');
    setLocale('vi');
    expect(entryInActiveLanguage(former).label).toBe('Nhập vật tư');
  });

  it('수량 글자도 바꾸고 모르는 글은 그대로 둔다', () => {
    setLocale('vi');

    expect(entryInActiveLanguage(entry({ label: '옛 작업', qtyText: '3개' }))).toMatchObject({
      label: '옛 작업',
      qtyText: '3 gói',
    });
    expect(entryInActiveLanguage(entry({ summary: 'LOT-1 24' })).summary).toBe('LOT-1 24');
  });
});
