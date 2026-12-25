import { describe, expect, it } from 'vitest';

import { emptyForm, sameForm } from './form-state';
import { kindOf } from './judgment';
import { restoreMeasured } from './measurement-inputs';
import {
  emptyXrfPartCount,
  hasInvalidXrf,
  hasPartialXrf,
  judgeXrf,
  ppmOf,
  withXrfJudgment,
  withXrfPart,
  withXrfReading,
  xrfJudgmentOf,
  xrfMeasurementsOf,
  xrfPartInputOf,
  xrfPartOf,
  xrfSummaryOf,
  xrfValueSummaryOf,
  type XrfForm,
  type XrfPart,
} from './xrf';

const pin: XrfPart = {
  itemId: 1,
  name: 'RoHS XRF ① 핀',
  materialName: 'BRASS-ZINC',
  elements: [
    { elementCode: 'Cr', upperLimitPpm: 700 },
    { elementCode: 'Cd', upperLimitPpm: 70 },
  ],
};

const body: XrfPart = {
  itemId: 2,
  name: 'RoHS XRF ② 몸체',
  materialName: 'PE',
  elements: [
    { elementCode: 'Cl', upperLimitPpm: 900 },
    { elementCode: 'Sn', upperLimitPpm: 900 },
  ],
};

const filled = (entries: [number, string, string | 'ND'][]): XrfForm =>
  entries.reduce<XrfForm>(
    (form, [itemId, code, value]) =>
      withXrfReading(form, itemId, code, value === 'ND' ? { nd: true } : { text: value }),
    {},
  );

describe('ppmOf', () => {
  it('reads non-negative decimals only', () => {
    expect(ppmOf('42.85')).toBe(42.85);
    expect(ppmOf(' .5 ')).toBe(0.5);
    expect(ppmOf('-1')).toBeNull();
    expect(ppmOf('ND')).toBeNull();
    expect(ppmOf('')).toBeNull();
  });
});

describe('judgeXrf', () => {
  it('accepts ND and values within the upper limit, rejects values above it', () => {
    expect(judgeXrf({ text: '', nd: true }, 70)).toBe('ACCEPTED');
    expect(judgeXrf({ text: '70', nd: false }, 70)).toBe('ACCEPTED');
    expect(judgeXrf({ text: '70.01', nd: false }, 70)).toBe('REJECTED');
  });

  it('leaves empty or unreadable values unjudged', () => {
    expect(judgeXrf(undefined, 70)).toBeNull();
    expect(judgeXrf({ text: '', nd: false }, 70)).toBeNull();
    expect(judgeXrf({ text: 'abc', nd: false }, 70)).toBeNull();
  });
});

describe('xrfSummaryOf', () => {
  it('counts filled parts, exceeded and missing elements', () => {
    const form = filled([
      [1, 'Cr', '42.85'],
      [1, 'Cd', 'ND'],
      [2, 'Cl', '967.48'],
    ]);
    expect(xrfSummaryOf([pin, body], form)).toEqual({
      parts: 2,
      filledParts: 1,
      exceeded: 1,
      missing: 1,
    });
  });
});

describe('xrfJudgmentOf', () => {
  it('is NONE without parts, rejected on any exceed, pending while missing', () => {
    expect(xrfJudgmentOf(xrfSummaryOf([], {}))).toBe('NONE');
    expect(xrfJudgmentOf({ parts: 1, filledParts: 0, exceeded: 1, missing: 1 })).toBe('REJECTED');
    expect(xrfJudgmentOf({ parts: 1, filledParts: 0, exceeded: 0, missing: 1 })).toBeNull();
    expect(xrfJudgmentOf({ parts: 1, filledParts: 1, exceeded: 0, missing: 0 })).toBe('ACCEPTED');
  });
});

describe('withXrfJudgment', () => {
  it('keeps the item judgment when the plan has no XRF parts', () => {
    expect(withXrfJudgment('ACCEPTED', 'NONE', 5)).toBe('ACCEPTED');
    expect(withXrfJudgment(null, 'NONE', 5)).toBeNull();
  });

  it('rejects on an XRF exceed even before other items are filled', () => {
    expect(withXrfJudgment(null, 'REJECTED', 5)).toBe('REJECTED');
    expect(withXrfJudgment('ACCEPTED', 'REJECTED', 5)).toBe('REJECTED');
  });

  it('waits for missing XRF values before accepting', () => {
    expect(withXrfJudgment('ACCEPTED', null, 5)).toBeNull();
    expect(withXrfJudgment('REJECTED', null, 5)).toBe('REJECTED');
    expect(withXrfJudgment('ACCEPTED', 'ACCEPTED', 5)).toBe('ACCEPTED');
  });

  it('cannot judge without an inspected quantity', () => {
    expect(withXrfJudgment('REJECTED', 'REJECTED', null)).toBeNull();
    expect(withXrfJudgment('ACCEPTED', 'ACCEPTED', 0)).toBeNull();
  });
});

describe('XRF input in the form history', () => {
  it('treats cleared XRF inputs as unchanged', () => {
    const base = emptyForm('2026-12-08T15:25');
    const typed = { ...base, xrf: withXrfReading(base.xrf, 1, 'Cr', { text: '42.85' }) };
    const cleared = { ...typed, xrf: withXrfReading(typed.xrf, 1, 'Cr', { text: ' ' }) };
    expect(sameForm(base, typed)).toBe(false);
    expect(sameForm(base, cleared)).toBe(true);
  });

  it('notices sample name and ND changes', () => {
    const base = emptyForm('2026-12-08T15:25');
    expect(
      sameForm(base, { ...base, xrf: withXrfPart(base.xrf, 1, { sampleName: 'PIN-1' }) }),
    ).toBe(false);
    expect(sameForm(base, { ...base, xrf: withXrfReading(base.xrf, 2, 'Cl', { nd: true }) })).toBe(
      false,
    );
  });

  it('notices a report attached to a part', () => {
    const base = emptyForm('2026-12-08T15:25');
    expect(sameForm(base, { ...base, xrf: withXrfPart(base.xrf, 1, { attachmentId: 3001 }) })).toBe(
      false,
    );
  });
});

describe('xrfPartOf', () => {
  it('reads the part from an XRF inspection item and its current limits', () => {
    expect(
      xrfPartOf({
        inspectionItemSpecId: 41,
        inspectionItemName: 'RoHS XRF ① 핀',
        xrfMaterialName: '금속 · BRASS-ZINC',
        xrfLimits: [{ elementCode: 'Cd', upperLimitPpm: 70 }],
      }),
    ).toEqual({
      itemId: 41,
      name: 'RoHS XRF ① 핀',
      materialName: '금속 · BRASS-ZINC',
      elements: [{ elementCode: 'Cd', upperLimitPpm: 70 }],
    });
  });

  it('keeps XRF items out of the dimension and OK/NG lists', () => {
    expect(kindOf({ dataTypeCode: 'XRF' })).toBe('xrf');
    expect(kindOf({ dataTypeCode: 'NUMERIC' })).toBe('dimension');
    expect(kindOf({ dataTypeCode: 'BOOLEAN' })).toBe('check');
  });
});

describe('XRF 측정값 보내기 · 되살리기', () => {
  it('부위마다 측정값 한 줄 — 채운 원소만 · ND 는 notDetected · 시험일시는 measuredAt 으로 보낸다', () => {
    const form = withXrfPart(
      filled([
        [1, 'Cr', '42.85'],
        [1, 'Cd', 'ND'],
      ]),
      1,
      {
        sampleName: ' PIN-1 ',
        testedAt: '2026-12-08T15:25',
      },
    );

    expect(xrfMeasurementsOf([pin, body], form, '2026-12-08T16:00:00+07:00')).toEqual([
      {
        inspectionItemSpecId: 1,
        sampleNo: 1,
        judgmentCode: 'ACCEPTED',
        measuredAt: '2026-12-08T15:25:00+07:00',
        xrf: {
          sampleName: 'PIN-1',
          elements: [
            { elementCode: 'Cr', contentPpm: 42.85 },
            { elementCode: 'Cd', notDetected: true },
          ],
        },
      },
    ]);
  });

  it('덜 채운 부위도 임시 저장용으로 보내고, 한도를 넘은 원소가 있으면 불합격으로 보낸다', () => {
    const [row] = xrfMeasurementsOf([body], filled([[2, 'Cl', '950']]), 'AT');

    expect(row?.judgmentCode).toBe('REJECTED');
    expect(row?.measuredAt).toBe('AT');
    expect(row?.xrf).toEqual({ elements: [{ elementCode: 'Cl', contentPpm: 950 }] });
  });

  it('성적서만 붙인 부위도 attachmentId 를 실어 보낸다', () => {
    const [row] = xrfMeasurementsOf([pin], withXrfPart({}, 1, { attachmentId: 3001 }), 'AT');

    expect(row?.xrf).toEqual({ attachmentId: 3001, elements: [] });
  });

  it('숫자가 아닌 함량은 보내지 않고 hasInvalidXrf 로 막는다', () => {
    const form = filled([[2, 'Cl', '9OO']]);

    expect(xrfMeasurementsOf([body], form, 'AT')).toEqual([]);
    expect(hasInvalidXrf(form)).toBe(true);
    expect(hasInvalidXrf(filled([[2, 'Cl', '900']]))).toBe(false);
  });

  it('서버 측정값의 xrf 를 시료명 · 시험일시(공장 시각) · 함량 · ND 로 되살린다', () => {
    expect(
      xrfPartInputOf(
        {
          sampleName: 'PIN-1',
          attachmentId: 3001,
          elements: [
            {
              elementCode: 'Cr',
              contentPpm: 42.85,
              notDetected: false,
              limitPpm: 700,
              judgmentCode: 'ACCEPTED',
            },
            { elementCode: 'Cd', notDetected: true, limitPpm: 70, judgmentCode: 'ACCEPTED' },
          ],
        },
        '2026-12-08T08:25:00Z',
      ),
    ).toEqual({
      sampleName: 'PIN-1',
      testedAt: '2026-12-08T15:25',
      attachmentId: 3001,
      readings: { Cr: { text: '42.85', nd: false }, Cd: { text: '', nd: true } },
    });
  });

  it('임시 저장을 다시 열면 XRF 항목의 측정값을 XRF 입력으로 되살린다', () => {
    const spec = {
      inspectionItemSpecId: 1,
      inspectionPlanVersionId: 1,
      sequenceNo: 1,
      inspectionItemCode: 'X1',
      inspectionItemName: 'RoHS XRF ① 핀',
      dataTypeCode: 'XRF',
      measurementCount: 1,
      requiredFlag: true,
      automaticJudgment: true,
    } as Parameters<typeof restoreMeasured>[1][number];

    const form = restoreMeasured(
      emptyForm('2026-12-08T16:00'),
      [spec],
      [
        {
          inspectionItemSpecId: 1,
          sampleNo: 1,
          judgmentCode: 'ACCEPTED',
          measuredAt: '2026-12-08T15:25:00+07:00',
          xrf: {
            elements: [{ elementCode: 'Cr', contentPpm: 12, notDetected: false, limitPpm: 700 }],
          },
        },
      ],
      { aqlDefects: false, keepRejected: false },
    );

    expect(form.xrf[1]?.readings.Cr).toEqual({ text: '12', nd: false });
    expect(form.xrf[1]?.testedAt).toBe('2026-12-08T15:25');
    expect(form.checks[1]).toBeUndefined();
  });
});

describe('xrfValueSummaryOf', () => {
  const element = (code: string, judgmentCode?: string, contentPpm?: number) => ({
    elementCode: code,
    notDetected: contentPpm === undefined,
    limitPpm: 700,
    ...(contentPpm === undefined ? {} : { contentPpm }),
    ...(judgmentCode === undefined ? {} : { judgmentCode }),
  });

  it('names the elements over the limit', () => {
    expect(
      xrfValueSummaryOf({
        elements: [element('Cr', 'ACCEPTED', 42), element('Pb', 'REJECTED', 812)],
      }),
    ).toEqual({ kind: 'exceeded', elements: [{ elementCode: 'Pb', contentPpm: 812 }] });
  });

  it('is within the limits when every element is judged and none exceeds', () => {
    expect(
      xrfValueSummaryOf({ elements: [element('Cr', 'ACCEPTED', 42), element('Cd', 'ACCEPTED')] }),
    ).toEqual({ kind: 'within' });
  });

  it('is missing when an element is not judged yet or nothing was entered', () => {
    expect(xrfValueSummaryOf({ elements: [element('Cr', undefined, 42)] })).toEqual({
      kind: 'missing',
    });
    expect(xrfValueSummaryOf({ elements: [] })).toEqual({ kind: 'missing' });
  });
});

describe('비워 둔 XRF 부위', () => {
  it('모두 비운 부위는 세고, 일부만 넣은 부위는 따로 가린다', () => {
    const parts = [pin, body];
    expect(emptyXrfPartCount(parts, {})).toBe(2);
    expect(hasPartialXrf(parts, {})).toBe(false);

    const started = withXrfReading({}, pin.itemId, 'Cr', { text: '12' });
    expect(emptyXrfPartCount(parts, started)).toBe(1);
    expect(hasPartialXrf(parts, started)).toBe(true);

    const filled = withXrfReading(started, pin.itemId, 'Cd', { nd: true });
    expect(hasPartialXrf(parts, filled)).toBe(false);
  });
});
