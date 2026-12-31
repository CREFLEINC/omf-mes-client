import { messages } from '@omf-mes/i18n';

import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { listLotNos, lotLabelOf } from '../../patterns/lot-short-no';
import { useLotUnits, withLotUnit } from '../../patterns/lot-unit';
import { masterName } from '../../patterns/master-name';
import { rowNumberStyle } from '../../patterns/row-number';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';
import { useWaitingReturns, type ReturnWorkOrder, type ReturnWorkOrderLot } from './queries';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.materialReturn;

const qtyNumber = (qty: number): string =>
  qty.toLocaleString('en-US', { maximumFractionDigits: 6 });

const keepBrackets = (name: string): string =>
  name.replace(/【\s+/gu, '【\u00a0').replace(/\s+】/gu, '\u00a0】');

const lineNameOf = (workOrder: ReturnWorkOrder): string =>
  masterName({ nameVi: workOrder.lineNameVi }, workOrder.lineName ?? '');

export const WaitingReturnList = ({
  isQueued,
  onPick,
}: {
  isQueued: (workOrderId: number, lotId: number) => boolean;
  onPick: (workOrder: ReturnWorkOrder, lot: ReturnWorkOrderLot) => void;
}) => {
  const failureText = useLoadFailure();
  const warehouse = useTerminalWarehouseScope();
  const waiting = useWaitingReturns(warehouse);

  const unitOf = useLotUnits(
    (waiting.data ?? []).flatMap((group) =>
      group.lots.map((lot) => ({ lotNo: lot.lotNo, itemId: lot.item.itemId })),
    ),
  );

  const loading = warehouse !== null && waiting.isPending;

  if (!loading && waiting.data === undefined) {
    return (
      <FailureBanner
        variant="error"
        title={
          warehouse === null
            ? t.pda.waiting.loadFailed
            : failureText(waiting.error, t.pda.waiting.loadFailed, {
                caution: t.pda.waiting.loadCaution,
              })
        }
      />
    );
  }

  const groups = (waiting.data ?? [])
    .map(({ workOrder, lots }) => ({
      workOrder,
      lots: lots.filter((lot) => !isQueued(workOrder.workOrderId, lot.lotId)),
    }))
    .filter((group) => group.lots.length > 0);
  const lots = groups.flatMap((group) => group.lots);
  if (!loading && lots.length === 0) return <EmptyList text={t.pda.waiting.empty} />;

  const shorts = listLotNos(lots.map((lot) => lot.lotNo));
  let no = 0;

  return (
    <>
      <h2 className="list-title">
        {t.pda.waiting.title}
        {loading ? null : (
          <span className="list-title__count">{t.pda.waiting.count(lots.length)}</span>
        )}
      </h2>
      <div className="list-box">
        <table className="pda-table mreturn-waiting" style={rowNumberStyle(lots.length)}>
          <colgroup>
            <col className="pda-table__col-no" />
            <col />
            <col className="mreturn-waiting__col-lot" />
            <col className="mreturn-waiting__col-qty" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="pda-table__no">
                {t.pda.waiting.columns.no}
              </th>
              <th scope="col">{t.pda.waiting.columns.item}</th>
              <th scope="col">{t.pda.waiting.columns.lot}</th>
              <th scope="col" className="pda-table__num">
                {t.pda.waiting.columns.qty}
              </th>
            </tr>
          </thead>
          {loading ? <LoadingRows label={t.findByWo.loading} columns={4} /> : null}
          {groups.map(({ workOrder, lots: ownLots }) => (
            <tbody key={workOrder.workOrderId}>
              <tr>
                <th scope="colgroup" colSpan={4} className="mreturn-waiting__group">
                  <span className="mreturn-waiting__line">{lineNameOf(workOrder)}</span>
                  <span className="mreturn__wo-no">{workOrder.workOrderNo}</span>
                  {workOrder.finalized ? (
                    <span className="mreturn__chip mreturn__chip--warn">
                      {t.findByWo.finalized}
                    </span>
                  ) : null}
                </th>
              </tr>
              {ownLots.map((lot) => {
                no += 1;
                const label = lotLabelOf(lot.lotNo, shorts);

                return (
                  <tr
                    key={lot.lotId}
                    data-open="true"
                    onClick={() => {
                      onPick(workOrder, lot);
                    }}
                  >
                    <td className="pda-table__no">{no}</td>
                    <td className="mreturn-waiting__item">
                      <button
                        type="button"
                        className="pda-table__open"
                        aria-label={t.pda.waiting.open(lot.item.itemCode, lot.item.itemName, label)}
                        onClick={(event) => {
                          event.stopPropagation();
                          onPick(workOrder, lot);
                        }}
                      >
                        <FitName
                          className="mreturn-waiting__code"
                          text={lot.item.itemCode}
                          min={10}
                          lines={1}
                          whole
                          plain
                        />
                        <FitName
                          className="mreturn-waiting__name"
                          text={keepBrackets(lot.item.itemName)}
                          min={10}
                          lines={2}
                          whole
                        />
                      </button>
                    </td>
                    <td className="mreturn-waiting__lot">
                      <FitName
                        lotNo={lot.lotNo}
                        text={withLotUnit(
                          label,
                          unitOf({ lotNo: lot.lotNo, itemId: lot.item.itemId }),
                        )}
                        min={9}
                        lines={1}
                        whole
                        plain
                      />
                    </td>
                    <td className="pda-table__num">
                      <span className="pda-table__strong">
                        {qtyNumber(lot.fieldReturnPendingQty)}
                      </span>
                      <small className="mreturn-waiting__uom">{lot.uom.uomCode}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </>
  );
};
