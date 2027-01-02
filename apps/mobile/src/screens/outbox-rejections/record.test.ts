import type { ApiError } from '@omf-mes/api-client';
import { setLocale } from '@omf-mes/i18n';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const refused = (message: string): ApiError => ({
  kind: 'stateLocked',
  errors: [{ scope: 'screen', code: 'STATE_LOCKED', message }],
});

describe('베트남어로 볼 때의 실패 사유', () => {
  let record: typeof import('./record');

  beforeAll(async () => {
    setLocale('vi');
    record = await import('./record');
  });

  afterAll(() => {
    setLocale('ko');
  });

  it.each([
    ['이미 출고한 대차입니다.', 'Xe đẩy này đã xuất kho rồi.'],
    ['취소(요청)된 출고입니다.', 'Phiếu xuất kho này đã hủy hoặc đang yêu cầu hủy.'],
  ])('한국어로 저장된 「%s」를 베트남어로 보인다', (message, shown) => {
    expect(record.shortReasonOf(refused(message))).toBe(shown);
    expect(record.reasonOf(refused(message))).toBe(shown);
  });

  it('옮긴 글이 없는 한국어 사유는 종류별 베트남어 안내로 보인다', () => {
    expect(record.reasonOf(refused('모르는 사유입니다.'))).toBe(
      'Trạng thái hiện tại không cho phép làm việc này.',
    );
  });

  it('서버가 베트남어로 준 사유는 그대로 보인다', () => {
    expect(record.reasonOf(refused('Lý do khác.'))).toBe('Lý do khác.');
  });
});
