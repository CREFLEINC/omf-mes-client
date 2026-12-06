import { useMemo } from 'react';

import { canDrawHangul, rasterizeHangul } from '../../patterns/label/lot-label-tspl';
import {
  MATERIAL_DEFAULT_PAPER,
  layoutMaterialSheet,
  type MaterialLotLabelFields,
} from '../../patterns/label/material-sheet';
import { sheetMeasure, type LabelPaperSize } from '../../patterns/label/sheet';
import { SheetPreview } from '../../patterns/label/sheet-preview';

/**
 * 자재 LOT 라벨 한 장을 **종이와 같은 자리**에 그린다(사용자 지시 2026-11-23 「미리보기 배치가 실제와 너무 달라」).
 *
 * ⭐ 자리는 인쇄와 같은 `layoutMaterialSheet` 에서 받는다 — 판(100 × 100 · 100 × 50) · 줄 크기 · 줄 바꿈 · 선 ·
 *    QR 자리가 같다. 폭 재기도 인쇄와 같은 길(`sheetMeasure`)이라 한글 줄이 줄어드는 자리도 같다.
 * `paper` — 프린터에 걸린 라벨지(`useLabelPaper`). 모르면 기본 판.
 */
export const LabelPreview = ({
  fields,
  paper,
  className = 'mll-label-svg',
}: {
  fields: MaterialLotLabelFields;
  paper: LabelPaperSize | null;
  /** 그림 크기를 정하는 칸 — 화면마다 자기 CSS 에 둔다. */
  className?: string;
}) => {
  const sheet = useMemo(() => {
    const rasterize = canDrawHangul() ? rasterizeHangul : undefined;

    return layoutMaterialSheet(fields, paper ?? MATERIAL_DEFAULT_PAPER, {
      measure: sheetMeasure(rasterize),
      bilingual: rasterize !== undefined,
    });
  }, [fields, paper]);

  return <SheetPreview sheet={sheet} label={fields.lotNo} className={className} />;
};
