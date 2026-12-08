import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { useLabelPaper } from '../../patterns/label/label-paper';
import { MATERIAL_DEFAULT_PAPER, materialSheetOverflow } from '../../patterns/label/material-sheet';
import { materialLotLabelFieldsOf } from '../../patterns/material-lot-label-print';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { PuButton, PuDialog, PuNote } from '../../patterns/pop-uniform';
import { LabelPreview } from './label-preview';
import type { LabelLot } from './types';

const t = messages.popMaterialLotLabel.preview;

export interface PreviewDialogProps {
  lots: readonly LabelLot[];
  /** 재인쇄면 고른 사유 이름 — 첫 발행이면 null. */
  reasonName: string | null;
  onCancel: () => void;
  onPrint: () => void;
}

/**
 * 라벨 미리 보기(screens/P-01-01.md 「라벨 미리 보기」 · FR-007·008 · 규칙 16 — 머리 X 없이 [취소] + [N장 인쇄]).
 *
 * ⭐ 실제 라벨과 같은 자리 · 같은 값으로 그린다(`label-preview` — 인쇄의 `layoutMaterialSheet` 를 그대로 쓴다).
 *    QR 에는 자재 관리 LOT 번호만 실린다(지금 규칙). 재인쇄면 「재인쇄 N회」(다음 회차)를 함께 보인다.
 */
export const PreviewDialog = ({ lots, reasonName, onCancel, onPrint }: PreviewDialogProps) => {
  const [index, setIndex] = useState(0);
  const lot = lots[Math.min(index, lots.length - 1)];
  const isReprint = reasonName !== null;
  /* 판은 프린터에 걸린 라벨지가 정한다 — 인쇄(`printMaterialLotLabel`)와 같은 프린터의 라벨지를 읽는다. */
  const paper = useLabelPaper(terminalPrinterName());
  const fields = useMemo(
    () =>
      lot === undefined ? null : materialLotLabelFieldsOf(lot, (lot.lastIssue?.issueSeq ?? 0) + 1),
    [lot],
  );

  /*
   * ⭐ 걸린 라벨지에 들지 않는 장 — [인쇄] 전에 알린다(사용자 지시 2026-12-07). 그 장은 눌러도 발행하지 않는다
   *    (`prepareLabel` 이 기록 전에 걸러 낸다). 모두 안 들면 [인쇄]를 막는다.
   */
  const overflowCount = useMemo(
    () =>
      lots.filter(
        (each) =>
          materialSheetOverflow(
            materialLotLabelFieldsOf(each, (each.lastIssue?.issueSeq ?? 0) + 1),
            paper,
          ).length > 0,
      ).length,
    [lots, paper],
  );
  const shownPaper = paper ?? MATERIAL_DEFAULT_PAPER;

  if (lot === undefined || fields === null) return null;

  return (
    <PuDialog
      title={isReprint ? t.reprintTitle : t.title}
      onClose={onCancel}
      footer={
        <>
          {/* 장 수는 [N장 인쇄]가 이미 말한다 — 따로 두지 않는다(사용자 지시 2026-11-19). */}
          <PuButton onClick={onCancel}>{t.close}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={overflowCount >= lots.length}
            onClick={onPrint}
          >
            {isReprint ? t.reprint(lots.length) : t.print(lots.length)}
          </PuButton>
        </>
      }
    >
      {overflowCount > 0 ? (
        <PuNote tone="bad" live>
          {t.overflow(overflowCount, lots.length, shownPaper.widthMm, shownPaper.heightMm)}
        </PuNote>
      ) : null}
      {/* 종이와 같은 자리 · 같은 값으로 그린다 — 회차는 라벨 오른쪽 위 `#n`(다음 회차). */}
      <figure className="mll-preview">
        <LabelPreview fields={fields} paper={paper} />
        {isReprint ? (
          <figcaption className="mll-preview-reissue">
            {t.reissue((lot.lastIssue?.issueSeq ?? 0) + 1)}
          </figcaption>
        ) : null}
      </figure>
      {lots.length > 1 ? (
        <nav className="mll-preview-pager" aria-label={t.page(index + 1, lots.length)}>
          <PuButton
            disabled={index <= 0}
            onClick={() => {
              setIndex(index - 1);
            }}
          >
            {t.prev}
          </PuButton>
          <span>{t.page(index + 1, lots.length)}</span>
          <PuButton
            disabled={index >= lots.length - 1}
            onClick={() => {
              setIndex(index + 1);
            }}
          >
            {t.next}
          </PuButton>
        </nav>
      ) : null}
    </PuDialog>
  );
};
