import { messages } from '@omf-mes/i18n';

import { formatBaseQty } from '../../patterns/package-qty';
import { PuButton, PuDialog, PuNote } from '../../patterns/pop-uniform';
import type { ReturnLabelLot, ReturnLabelResult } from '../../patterns/return-label-print';

const words = () => messages.materialReturn.relabel;

export type RelabelOutcome =
  | { kind: 'later' }
  | { kind: 'printed'; count: number }
  | { kind: 'failed'; reason: string | null };

export const relabelOutcomeOf = (results: readonly ReturnLabelResult[]): RelabelOutcome => {
  const failed = results.find((result) => result.outcome !== 'printed');

  return failed === undefined
    ? { kind: 'printed', count: results.length }
    : { kind: 'failed', reason: failed.message };
};

/** 받은 수량이 생산 POP 반납 라벨과 다를 때 — 받은 수량으로 같은 LOT 라벨을 다시 낸다(#2772). */
export const RelabelDialog = ({
  lots,
  uomCodeOf,
  isPrinting,
  canPrint,
  onPrint,
  onLater,
}: {
  lots: readonly ReturnLabelLot[];
  uomCodeOf: (lotId: number) => string;
  isPrinting: boolean;
  canPrint: boolean;
  onPrint: () => void;
  onLater: () => void;
}) => {
  const t = words();

  return (
    <PuDialog
      title={t.title}
      onClose={() => {
        if (!isPrinting) onLater();
      }}
      footer={
        <>
          <PuButton disabled={isPrinting} onClick={onLater}>
            {t.later}
          </PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={!canPrint || isPrinting}
            onClick={onPrint}
          >
            {isPrinting ? t.printing : t.print}
          </PuButton>
        </>
      }
    >
      <PuNote>{t.body(lots.length)}</PuNote>
      <ul className="pmr-label-list">
        {lots.map((lot) => (
          <li key={lot.lotId}>
            <b className="pu-mono">{lot.itemCode}</b>
            <span className="pu-mono pmr-lotno">{lot.lotNo}</span>
            <span>{formatBaseQty(lot.qty, uomCodeOf(lot.lotId))}</span>
          </li>
        ))}
      </ul>
    </PuDialog>
  );
};
