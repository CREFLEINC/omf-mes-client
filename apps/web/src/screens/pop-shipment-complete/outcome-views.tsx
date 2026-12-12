import { messages } from '@omf-mes/i18n';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { PuKv, PuNote, PuSection } from '../../patterns/pop-uniform';
import { qtyWithUom, totalsOf, uomOf, type Completion, type CompletionResult } from './model';

const t = messages.popShipmentComplete;

const requestLine = (completion: Completion): string =>
  `${completion.shipmentRequestNo}, ${completion.customer.partnerName}`;

export const completedByOf = (completion: Completion): string | null => {
  const done = completion.completedShipment;
  if (done === null || done.completedTerminal === null || done.completedWorker === null)
    return null;
  return t.result.who(
    done.completedTerminal.terminalCode,
    done.completedWorker.workerName,
    done.completedWorker.workerNo,
  );
};

export interface ResultViewProps {
  result: CompletionResult;
  workerNo: string | null;
}

export const ResultView = ({ result, workerNo }: ResultViewProps) => {
  const totals = totalsOf(result.completion);
  const completedBy = completedByOf(result.completion);
  const items = [
    {
      label: t.result.shipmentNo,
      value: <b className="pu-mono">{result.shipmentNo}</b>,
    },
    { label: t.result.request, value: requestLine(result.completion) },
    { label: t.result.completedAt, value: formatPlantDateTime(result.completedAt) ?? '' },
    ...(completedBy !== null
      ? [{ label: t.result.completedBy, value: completedBy }]
      : workerNo !== null
        ? [{ label: t.result.worker, value: workerNo }]
        : []),
    {
      label: t.result.qty,
      value: t.result.qtyValue(
        qtyWithUom(totals.qty, uomOf(result.completion)),
        totals.lineCount,
        totals.lotCount,
        totals.over > 0 ? qtyWithUom(totals.over, uomOf(result.completion)) : null,
      ),
    },
    ...((result.goodsIssues ?? []).length > 0
      ? [
          {
            label: t.bu012.goodsIssues,
            value: (
              <ul className="pop-ship-goods-issues">
                {(result.goodsIssues ?? []).map((issue) => (
                  <li key={issue.goodsIssueNo}>
                    {t.bu012.goodsIssue(issue.goodsIssueNo, issue.warehouseName, issue.plantName)}
                  </li>
                ))}
              </ul>
            ),
          },
        ]
      : []),
    ...(result.completion.warehouses.length > 0
      ? [
          {
            label: t.result.warehouses,
            value: result.completion.warehouses
              .map((warehouse) =>
                t.result.warehouseValue(
                  warehouse.warehouseName,
                  qtyWithUom(warehouse.qty, uomOf(result.completion)),
                ),
              )
              .join(', '),
          },
        ]
      : []),
  ];

  return (
    <PuSection grow={false} label={t.result.title}>
      <PuNote tone="ok">{t.result.title}</PuNote>
      <PuKv items={items} />
    </PuSection>
  );
};

export const AlreadyView = ({ completion }: { completion: Completion }) => {
  const done = completion.completedShipment;
  const completedBy = completedByOf(completion);

  return (
    <PuSection grow={false} label={t.already.heading}>
      <PuNote tone="warn">{t.already.title}</PuNote>
      {done !== null && (
        <PuKv
          items={[
            { label: t.already.shipmentNo, value: <b className="pu-mono">{done.shipmentNo}</b> },
            { label: t.already.request, value: requestLine(completion) },
            { label: t.already.completedAt, value: formatPlantDateTime(done.completedAt) ?? '' },
            ...(completedBy !== null ? [{ label: t.result.completedBy, value: completedBy }] : []),
          ]}
        />
      )}
    </PuSection>
  );
};
