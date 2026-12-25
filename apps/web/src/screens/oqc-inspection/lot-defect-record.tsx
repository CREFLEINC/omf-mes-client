import { messages } from '@omf-mes/i18n';

import { masterName } from '../../patterns/master-name';
import { formatBaseQty } from '../../patterns/package-qty';
import type { LotDefectRecord } from './types';

const labels = messages.popLotOqc.cancel;

export const LotDefectRecordView = ({
  record: { defects, defectLot, refills },
  uomCode,
}: {
  record: LotDefectRecord;
  uomCode: string;
}) => {
  const qtyText = (qty: number): string => formatBaseQty(qty, uomCode);
  const rows = [
    {
      label: messages.popLotOqc.entry.defects,
      values: defects.map(
        (defect) => `${masterName(defect, defect.defectName)} ${qtyText(defect.defectQty)}`,
      ),
    },
    {
      label: labels.removed,
      values: defectLot === null ? [] : [labels.lotQty(defectLot.lotNo, qtyText(defectLot.qty))],
    },
    {
      label: labels.refilled,
      values: refills.map((refill) => labels.lotQty(refill.sourceLotNo, qtyText(refill.qty))),
    },
  ].filter((row) => row.values.length > 0);
  if (rows.length === 0) return null;

  return (
    <dl className="oqc-lot-defect-record">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          {row.values.map((value) => (
            <dd key={value}>{value}</dd>
          ))}
        </div>
      ))}
    </dl>
  );
};
