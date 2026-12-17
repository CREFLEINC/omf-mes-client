import { describe, expect, it } from 'vitest';

import { emptyForm, sameForm } from './form-state';
import { kindOf } from './judgment';
import {
  judgeXrf,
  ppmOf,
  withXrfJudgment,
  withXrfPart,
  withXrfReading,
  xrfJudgmentOf,
  xrfPartOf,
  xrfSummaryOf,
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
