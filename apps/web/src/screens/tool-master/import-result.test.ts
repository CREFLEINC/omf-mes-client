import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  dataRowNumber,
  failureKey,
  failureReason,
  resultSummary,
  type BatchFailure,
} from './import-result';

const t = messages.toolMaster.import;

const failure = (overrides: Partial<BatchFailure> = {}): BatchFailure => ({
  index: 0,
  errors: [{ scope: 'field', field: 'moldCode', code: 'DUP', message: '이미 쓰는 코드입니다.' }],
  ...overrides,
});

describe('dataRowNumber', () => {
  it('0부터 세는 순번을 1부터 세는 줄 번호로 옮긴다', () => {
    expect(dataRowNumber(0)).toBe(1);
    expect(dataRowNumber(4)).toBe(5);
  });

  it('머리글을 가정해 두 칸 밀지 않는다', () => {
    expect(dataRowNumber(0)).not.toBe(2);
  });
});

describe('failureReason', () => {
  it('사유 여럿을 한 줄로 잇는다', () => {
    const reason = failureReason(
      failure({
        errors: [
          { scope: 'field', field: 'moldCode', code: 'A', message: '코드가 비었습니다.' },
          { scope: 'field', field: 'moldName', code: 'B', message: '이름이 비었습니다.' },
        ],
      }),
    );

    expect(reason).toBe('코드가 비었습니다. 이름이 비었습니다.');
  });

  it('빈 문구를 이어 붙이지 않는다', () => {
    const reason = failureReason(
      failure({
        errors: [
          { scope: 'field', field: 'moldCode', code: 'A', message: '   ' },
          { scope: 'field', field: 'moldName', code: 'B', message: '이름이 비었습니다.' },
        ],
      }),
    );

    expect(reason).toBe('이름이 비었습니다.');
  });

  it('쓸 수 있는 문구가 하나도 없으면 빈 글자다', () => {
    expect(
      failureReason(
        failure({ errors: [{ scope: 'field', field: 'moldCode', code: 'A', message: '' }] }),
      ),
    ).toBe('');
  });
});

describe('failureKey', () => {
  it('식별값이 오면 그대로 보인다', () => {
    expect(failureKey(failure({ key: 'TL-90' }))).toBe('TL-90');
  });

  it.each([undefined, '', '   '])('식별값이 %s 면 없다고 말한다', (key) => {
    expect(failureKey(failure({ key }))).toBe(t.keyUnknown);
  });
});

describe('resultSummary', () => {
  it('성공과 실패를 함께 말한다', () => {
    expect(resultSummary({ succeeded: 3, failed: [failure()] })).toEqual([
      t.succeeded(3),
      t.failed(1),
    ]);
  });

  it('실패가 없으면 그 사실을 말한다', () => {
    expect(resultSummary({ succeeded: 3, failed: [] })).toEqual([t.succeeded(3), t.allSucceeded]);
  });

  it('아무것도 안 들어갔으면 그 사실을 말한다', () => {
    expect(resultSummary({ succeeded: 0, failed: [failure()] })).toEqual([
      t.noneSucceeded,
      t.failed(1),
    ]);
  });

  it('두 줄이 언제나 선다', () => {
    expect(resultSummary({ succeeded: 0, failed: [] })).toHaveLength(2);
  });
});
