import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildMaterialLotLabelBytes } from './label/material-sheet';
import { PAPER_100X100, PAPER_100X50, PAPER_50X30 } from './label/sheet';
import { SAMPLE_LOT_LABEL, printSampleLotLabel, sampleLabelBytes } from './pop-sample-label';

afterEach(() => {
  delete window.pop;
});

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

describe('sampleLabelBytes — 걸린 라벨지에 맞는 견본', () => {
  it('100 × 100 · 100 × 50 이면 자재 LOT 라벨을 그 판으로 찍는다 — 실제 발행과 같은 함수', () => {
    for (const paper of [PAPER_100X100, PAPER_100X50]) {
      const bytes = sampleLabelBytes(paper);

      expect(Array.from(bytes)).toEqual(
        Array.from(buildMaterialLotLabelBytes(SAMPLE_LOT_LABEL, paper)),
      );
      expect(latin1(bytes)).toContain(
        `SIZE ${String(paper.widthMm)} mm,${String(paper.heightMm)} mm`,
      );
      expect(latin1(bytes)).toContain('"MATERIAL LOT"');
    }
  });

  it('50 × 30 이면 생산 LOT 라벨 견본을 찍는다', () => {
    const text = latin1(sampleLabelBytes(PAPER_50X30));

    expect(text).toContain('SIZE 50 mm,30 mm');
    expect(text).toContain('"PRODUCTION LOT"');
  });

  it('라벨지를 모르면 자재 LOT 라벨 기본 판(100 × 50)이다', () => {
    expect(latin1(sampleLabelBytes(null))).toContain('SIZE 100 mm,50 mm');
  });
});

describe('printSampleLotLabel', () => {
  it('⭐ 실제 발행과 같은 서식을 같은 통로(tspl)로 보낸다', async () => {
    const save = vi.fn().mockResolvedValue('C:/out/lot-sample.prn');
    window.pop = { rendition: { save } };

    await expect(printSampleLotLabel()).resolves.toBe('C:/out/lot-sample.prn');

    const [bytes, label, , format] = save.mock.calls[0] as [Uint8Array, string, string, string];

    /* 라벨지 통로(`labelMedia`)가 없으면 라벨지를 모른다 — 기본 판. */
    expect(Array.from(bytes)).toEqual(Array.from(sampleLabelBytes(null)));
    expect(label).toBe('lot-sample');
    expect(format).toBe('tspl');
  });

  it('셸 통로가 없으면 성공으로 넘기지 않는다', async () => {
    await expect(printSampleLotLabel()).rejects.toThrow('셸 인쇄 통로가 없습니다.');
  });
});
