import { describe, expect, it } from 'vitest';

import { DOCUMENT_TYPES } from './document-types';
import {
  DEFAULT_PROGRESS_FILTERS,
  readDateFilter,
  readFilters,
  readFlagFilter,
  readNumberFilter,
  readPage,
  toListQuery,
  toSearchParams,
  type ProgressFilters,
} from './filters';
import { documentTypeFixtures } from './fixtures';

const filters = (overrides: Partial<ProgressFilters> = {}): ProgressFilters => ({
  ...DEFAULT_PROGRESS_FILTERS,
  documentType: 'GOODS_RECEIPT',
  ...overrides,
});

describe('DEFAULT_PROGRESS_FILTERS', () => {
  it('아무 조건도 걸려 있지 않다', () => {
    expect(DEFAULT_PROGRESS_FILTERS).toEqual({
      documentType: '',
      warehouseId: '',
      status: '',
      from: '',
      to: '',
      cancellableOnly: false,
      q: '',
    });
  });
});

describe('readNumberFilter', () => {
  it('양의 정수만 조건으로 받는다', () => {
    expect(readNumberFilter('9301')).toBe('9301');
  });

  it('0과 음수와 소수는 조건이 아니다', () => {
    expect(readNumberFilter('0')).toBe('');
    expect(readNumberFilter('-3')).toBe('');
    expect(readNumberFilter('1.5')).toBe('');
  });

  it('숫자가 아닌 값은 조건이 아니다', () => {
    expect(readNumberFilter('창고')).toBe('');
    expect(readNumberFilter('')).toBe('');
  });

  it('16자리 이상은 조건이 아니다', () => {
    expect(readNumberFilter('999999999999999')).toBe('999999999999999');
    expect(readNumberFilter('1000000000000000')).toBe('');
  });
});

describe('readDateFilter', () => {
  it('있는 날짜만 조건으로 받는다', () => {
    expect(readDateFilter('2026-08-06')).toBe('2026-08-06');
  });

  it('없는 날짜는 조건이 아니다', () => {
    expect(readDateFilter('2026-02-31')).toBe('');
    expect(readDateFilter('2026-13-01')).toBe('');
  });

  it('모양이 다른 값은 조건이 아니다', () => {
    expect(readDateFilter('2026/08/06')).toBe('');
    expect(readDateFilter('')).toBe('');
  });
});

describe('readFlagFilter', () => {
  it("'1'만 켬으로 본다", () => {
    expect(readFlagFilter('1')).toBe(true);
    expect(readFlagFilter('false')).toBe(false);
    expect(readFlagFilter('true')).toBe(false);
    expect(readFlagFilter('0')).toBe(false);
    expect(readFlagFilter('')).toBe(false);
  });
});

describe('readFilters', () => {
  it('주소의 조건을 그대로 읽는다', () => {
    const params = new URLSearchParams(
      'ty=GOODS_RECEIPT&wh=12&st=SYN_STATUS_A&from=2026-08-01&to=2026-08-31&conly=1&q=SYN-GR',
    );

    expect(readFilters(params)).toEqual({
      documentType: 'GOODS_RECEIPT',
      warehouseId: '12',
      status: 'SYN_STATUS_A',
      from: '2026-08-01',
      to: '2026-08-31',
      cancellableOnly: true,
      q: 'SYN-GR',
    });
  });

  it('이상한 값은 조건에서 떨어뜨린다', () => {
    const params = new URLSearchParams('ty=%20%20&st=%20&from=2026-02-31&conly=yes');

    expect(readFilters(params)).toEqual({
      ...DEFAULT_PROGRESS_FILTERS,
      q: '',
    });
  });

  it('검색어는 다듬지 않고 읽는다', () => {
    expect(readFilters(new URLSearchParams('q=%20%20')).q).toBe('  ');
  });
});

describe('readPage', () => {
  it('주소가 가리키는 쪽을 읽는다', () => {
    expect(readPage(new URLSearchParams('page=3'))).toBe(3);
  });

  it('이상한 쪽 번호는 첫 쪽으로 본다', () => {
    expect(readPage(new URLSearchParams('page=0'))).toBe(1);
    expect(readPage(new URLSearchParams('page=abc'))).toBe(1);
    expect(readPage(new URLSearchParams())).toBe(1);
  });
});

describe('toSearchParams', () => {
  it('채운 조건만 주소에 적는다', () => {
    const params = toSearchParams(filters({ status: 'SYN_STATUS_A' }), 1);

    expect(params.toString()).toBe('ty=GOODS_RECEIPT&st=SYN_STATUS_A');
  });

  it('첫 쪽과 꺼진 취소 조건은 주소에 적지 않는다', () => {
    const params = toSearchParams(filters({ cancellableOnly: false }), 1);

    expect(params.has('page')).toBe(false);
    expect(params.has('conly')).toBe(false);
  });

  it('쪽과 취소 조건이 걸리면 주소에 적는다', () => {
    const params = toSearchParams(filters({ cancellableOnly: true }), 3);

    expect(params.get('conly')).toBe('1');
    expect(params.get('page')).toBe('3');
  });

  it('이상한 값은 주소에도 적지 않는다', () => {
    const params = toSearchParams(filters({ from: '2026-02-31', q: '   ' }), 1);

    expect(params.has('from')).toBe(false);
    expect(params.has('q')).toBe(false);
  });
});

describe('toListQuery — 조회가 성립하는가', () => {
  it('고정 유형 표로 질의를 만든다', () => {
    expect(toListQuery(filters(), DOCUMENT_TYPES, 1)).toEqual({
      documentTypeCode: 'GOODS_RECEIPT',
      cancellableOnly: false,
    });
  });

  it('유형을 고르지 않았으면 질의를 만들지 않는다', () => {
    expect(toListQuery(filters({ documentType: '' }), documentTypeFixtures, 1)).toBeNull();
  });

  it('표에 없는 유형이면 질의를 만들지 않는다', () => {
    expect(
      toListQuery(filters({ documentType: 'SYN_DOC_TYPE_Z' }), documentTypeFixtures, 1),
    ).toBeNull();
  });

  it('고를 수 없는 유형이면 질의를 만들지 않는다', () => {
    expect(
      toListQuery(filters({ documentType: 'INBOUND_RECEIPT' }), documentTypeFixtures, 1),
    ).toBeNull();
  });

  it('표를 채우면 같은 조건으로 질의가 만들어진다', () => {
    expect(toListQuery(filters(), documentTypeFixtures, 1)).toEqual({
      documentTypeCode: 'GOODS_RECEIPT',
      cancellableOnly: false,
    });
  });
});

describe('toListQuery — 조건 옮기기', () => {
  it('채운 조건만 질의에 싣는다', () => {
    const query = toListQuery(
      filters({
        warehouseId: '12',
        status: 'SYN_STATUS_A',
        from: '2026-08-01',
        to: '2026-08-31',
        q: 'SYN-GR',
      }),
      documentTypeFixtures,
      2,
    );

    expect(query).toEqual({
      documentTypeCode: 'GOODS_RECEIPT',
      warehouseId: 12,
      statusCode: 'SYN_STATUS_A',
      documentDateFrom: '2026-08-01',
      documentDateTo: '2026-08-31',
      cancellableOnly: false,
      q: 'SYN-GR',
      page: 2,
    });
  });

  it('창고가 없는 전표 유형에는 창고 조건을 싣지 않는다', () => {
    const query = toListQuery(
      filters({ documentType: 'PURCHASE_ORDER', warehouseId: '12' }),
      DOCUMENT_TYPES,
      1,
    );

    expect(query).toEqual({ documentTypeCode: 'PURCHASE_ORDER', cancellableOnly: false });
  });

  it('취소 가능 조건을 끄면 거짓을 싣는다 — 빼지 않는다', () => {
    const query = toListQuery(filters({ cancellableOnly: false }), documentTypeFixtures, 1);

    expect(query).toHaveProperty('cancellableOnly', false);
    expect(Object.keys(query ?? {})).toContain('cancellableOnly');
  });

  it('취소 가능 조건을 켜면 참을 싣는다', () => {
    expect(
      toListQuery(filters({ cancellableOnly: true }), documentTypeFixtures, 1)?.cancellableOnly,
    ).toBe(true);
  });

  it('첫 쪽이면 쪽을 싣지 않는다 — 서버 기본값이 1이다', () => {
    expect(toListQuery(filters(), documentTypeFixtures, 1)).not.toHaveProperty('page');
  });

  it('이상한 값은 질의에 싣지 않는다', () => {
    const query = toListQuery(filters({ from: '2026-13-01', q: '   ' }), documentTypeFixtures, 1);

    expect(query).toEqual({ documentTypeCode: 'GOODS_RECEIPT', cancellableOnly: false });
  });

  it('옛 주소의 번호 조건은 싣지 않는다', () => {
    const params = new URLSearchParams('ty=GOODS_RECEIPT&item=9301&lot=9601');

    expect(toListQuery(readFilters(params), documentTypeFixtures, 1)).toEqual({
      documentTypeCode: 'GOODS_RECEIPT',
      cancellableOnly: false,
    });
  });

  it('유형 코드를 표에 있는 값 그대로 싣는다', () => {
    expect(
      toListQuery(filters({ documentType: ' GOODS_ISSUE ' }), documentTypeFixtures, 1)
        ?.documentTypeCode,
    ).toBe('GOODS_ISSUE');
  });
});
