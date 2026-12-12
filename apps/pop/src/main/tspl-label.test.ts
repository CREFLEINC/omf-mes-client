import { describe, expect, it } from 'vitest';

import {
  LabelTooSmallError,
  SAMPLE_LOT,
  SAMPLE_SHIPPING,
  buildLotLabel,
  buildShippingLabel,
  escapeTspl,
} from './tspl-label';

const lot = buildLotLabel(SAMPLE_LOT);
const shipping = buildShippingLabel(SAMPLE_SHIPPING);

const pointOf = (label: string, needle: string): number => {
  const found = [...label.matchAll(/^TEXT [^,]+,[^,]+,"0",0,(\d+),\d+,"([^"]*)"/gm)].find(
    ([, , content]) => content?.includes(needle) === true,
  );

  if (found === undefined) throw new Error(`라벨에 없다: ${needle}`);

  return Number(found[1]);
};

const eachLabel: [string, string][] = [
  ['표준 LOT 라벨', lot],
  ['출하용 라벨', shipping],
];

describe('사양서 공통 인쇄 사양', () => {
  it.each([
    ['표준 LOT 라벨', lot],
    ['출하용 라벨', shipping],
  ])('%s 는 걸린 라벨지 크기로 대지를 잡는다', (_name, label) => {
    expect(label).toContain('SIZE 100 mm,60 mm');
  });

  it.each(eachLabel)('%s 의 글자는 전부 내장 폰트 "0" 이다', (_name, label) => {
    const fonts = [...label.matchAll(/^TEXT [^,]+,[^,]+,"([^"]+)"/gm)].map(([, font]) => font);

    expect(fonts.length).toBeGreaterThan(0);
    expect([...new Set(fonts)]).toEqual(['0']);
  });

  it.each(eachLabel)('%s 는 DataMatrix 를 싣는다', (_name, label) => {
    expect(label).toContain('DMATRIX ');
    expect(label).not.toContain('BARCODE ');
  });

  it.each(eachLabel)('%s 는 7pt 아래로 줄이지 않는다', (_name, label) => {
    const points = [...label.matchAll(/^TEXT [^,]+,[^,]+,"0",0,(\d+),/gm)].map(([, pt]) =>
      Number(pt),
    );

    expect(points.length).toBeGreaterThan(0);
    expect(Math.min(...points)).toBeGreaterThanOrEqual(7);
  });

  it('7pt 아래는 조용히 줄이지 않고 던진다', () => {
    expect(new LabelTooSmallError(6).message).toContain('7pt');
  });

  it.each(eachLabel)('%s 는 CRLF 로 끊고 인쇄로 끝난다', (_name, label) => {
    expect(label).not.toMatch(/[^\r]\n/);
    expect(label.endsWith('PRINT 1\r\n')).toBe(true);
  });

  it.each(eachLabel)('%s 는 영문·숫자만 싣는다', (_name, label) => {
    expect(label).toMatch(/^[\x20-\x7e\r\n]+$/);
  });
});

describe('표준 LOT 라벨 항목', () => {
  it.each([
    ['유형과 상태 한 줄', 'WIP  OK'],
    ['품번', 'PART NO.: PRT-000001'],
    ['품명', 'SAMPLE PART BLK'],
    ['LOT 번호', 'LOT NO.: 000000-A01'],
    ['수량과 단위', 'QTY: 1000 EA'],
    ['기준 일시', 'MFG DT: 26-08-05 14:25'],
  ])('%s 가 실린다', (_name, expected) => {
    expect(lot).toContain(`"${expected}"`);
  });

  it.each([
    ['대지', 'SIZE 100 mm,60 mm'],
    ['테두리', 'BOX 0,0,638,239,2'],
    ['2D 바코드 12mm 각', 'DMATRIX 527,24,96,96,'],
  ])('화면 쪽 서식과 같은 %s 를 쓴다', (_name, expected) => {
    expect(lot).toContain(expected);
  });

  it.each([['유형별 추가 항목', 'WO NO.: WO000000001']])('%s 가 실린다', (_name, expected) => {
    expect(lot).toContain(`"${expected}"`);
  });

  it('추가 항목이 없으면 그 줄을 비운다', () => {
    const { extra: _drop, ...without } = SAMPLE_LOT;

    expect(buildLotLabel(without)).not.toContain('WO NO.');
  });

  it('겹칠 수 있는 줄을 같은 높이에 두지 않는다', () => {
    const rowOf = (needle: string): string => {
      const found = [...lot.matchAll(/^TEXT [^,]+,([^,]+),"0",0,\d+,\d+,"([^"]*)"/gm)].find(
        ([, , content]) => content?.includes(needle) === true,
      );

      if (found === undefined) throw new Error(`라벨에 없다: ${needle}`);

      return found[1] ?? '';
    };

    expect(rowOf('WIP')).not.toBe(rowOf('PART NO.'));
    expect(rowOf('PART NO.')).not.toBe(rowOf('QTY:'));
    expect(rowOf('LOT NO.')).not.toBe(rowOf('QTY:'));
  });

  it('긴 상태가 와도 품번 줄을 침범하지 않는다', () => {
    const built = buildLotLabel({ ...SAMPLE_LOT, type: 'RAW', status: 'INSPECTION_PENDING' });

    const rows = [...built.matchAll(/^TEXT (\d+),(\d+),"0",0,(\d+),\d+,"([^"]*)"/gm)];
    const head = rows.find(([, , , , content]) => content?.startsWith('RAW') === true);
    const partNo = rows.find(([, , , , content]) => content?.startsWith('PART NO.') === true);

    expect(head).toBeDefined();
    expect(partNo).toBeDefined();

    expect(head?.[2]).not.toBe(partNo?.[2]);

    const point = Number(head?.[3] ?? 0);
    const width = (head?.[4]?.length ?? 0) * point * 0.5 * (203 / 72);

    expect(Number(head?.[1] ?? 0) + width).toBeLessThan(639);
  });

  it.each([
    ['PART NO.', 'PART NO.', 12],
    ['수량', 'QTY:', 12],
    ['LOT 번호', 'LOT NO.', 10],
    ['품명', 'SAMPLE PART BLK', 9],
    ['기준 일시', 'MFG DT', 8],
    ['추가 항목', 'WO NO.', 8],
  ])('%s 는 권장 상한을 넘지 않는다', (_name, needle, max) => {
    expect(pointOf(lot, needle)).toBeLessThanOrEqual(max);
  });

  it('긴 LOT 번호가 와도 크기 순서가 뒤집히지 않는다', () => {
    const long = buildLotLabel({
      ...SAMPLE_LOT,
      lotNo: '0001234500000012002607310001230007',
    });

    expect(pointOf(long, 'PART NO.')).toBeGreaterThanOrEqual(pointOf(long, 'LOT NO.'));
    expect(pointOf(long, 'LOT NO.')).toBeGreaterThanOrEqual(pointOf(long, 'SAMPLE PART BLK'));
    expect(pointOf(long, 'SAMPLE PART BLK')).toBeGreaterThanOrEqual(pointOf(long, 'MFG DT'));
  });

  it('시각적 우선순위대로 크기를 준다', () => {
    expect(pointOf(lot, 'PART NO.')).toBeGreaterThan(pointOf(lot, 'SAMPLE PART BLK'));
    expect(pointOf(lot, 'QTY:')).toBeGreaterThan(pointOf(lot, 'MFG DT'));
    expect(pointOf(lot, 'LOT NO.')).toBeGreaterThanOrEqual(pointOf(lot, 'SAMPLE PART BLK'));
  });

  it('바코드에 최소 식별정보만 싣는다', () => {
    expect(lot).toContain('"L1|WIP|PRT-000001|000000-A01|1000|EA"');
  });
});

describe('출하용 라벨 항목', () => {
  it.each([
    ['납품처', 'SHIP TO: SAMPLE BUYER CO., LTD.'],
    ['고객 품번', 'CUSTOMER P/N: CPN-000001'],
    ['내부 품번', 'PART NO.: FGD-000001'],
    ['품명', 'SAMPLE ASSY'],
    ['LOT 번호', 'LOT NO.: 000000-B01'],
    ['출하 수량', 'QTY: 100 EA'],
    ['박스 번호', 'BOX NO.: 07/40'],
    ['출하번호', 'SHIPMENT NO.: SHP-000001'],
    ['출하 일시', 'SHIP DT: 26-08-05 17:40'],
  ])('%s 가 실린다', (_name, expected) => {
    expect(shipping).toContain(`"${expected}"`);
  });

  it('고객 품번과 수량이 가장 크다', () => {
    const biggest = Math.min(pointOf(shipping, 'CUSTOMER P/N'), pointOf(shipping, 'QTY:'));

    expect(pointOf(shipping, 'PART NO.')).toBeLessThan(biggest);
    expect(pointOf(shipping, 'SHIPMENT NO.')).toBeLessThan(biggest);
    expect(pointOf(shipping, 'SHIP DT')).toBeLessThan(biggest);
  });

  it('바코드에 박스 순번까지 싣는다', () => {
    expect(shipping).toContain('"S1|SHP-000001|CPN-000001|000000-B01|100|EA|07"');
  });
});

describe('값에 섞인 특수문자', () => {
  it('큰따옴표와 역슬래시를 벗어난다', () => {
    expect(escapeTspl('HSG "A" \\ B')).toBe('HSG \\"A\\" \\\\ B');
  });

  it('바코드 구분자가 값에 섞이면 뺀다', () => {
    expect(buildLotLabel({ ...SAMPLE_LOT, partNo: 'A|B' })).toContain('"L1|WIP|A B|');
  });
});
