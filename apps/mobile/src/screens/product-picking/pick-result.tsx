import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { FitName } from '../../patterns/fit-name';
import type { ConfirmFailure, SplitRole } from '../product-lot-split-confirm/confirm';
import { PairTable } from '../product-lot-split-confirm/pair-table';
import type { ProductLotSplit } from '../product-lot-split-confirm/queries';
import {
  lineTiles,
  type PickRejection,
  type ShipmentLotPickResult,
  type ShipmentLotReplaceResult,
  type ShipmentLotUnpickResult,
  type ShipmentRequestLine,
} from './picking';
import '../../patterns/scan-result.css';

const t = messages.productPicking;
const splitText = messages.productLotSplitConfirm.notice;

export interface SplitPairNotice {
  kind: 'splitPair';
  lotNo: string;
  split: ProductLotSplit;
  scanned: SplitRole;
  trouble: Exclude<ConfirmFailure, 'already'> | null;
}

export type PickNotice =
  | SplitPairNotice
  | { kind: 'picked'; result: ShipmentLotPickResult }
  | { kind: 'duplicate'; lotNo: string; lineNo: number }
  | {
      kind: 'rejected';
      lotNo: string;
      line: ShipmentRequestLine | null;
      rejection: PickRejection | { kind: 'notFound' | 'noLine' | 'outOfScope' };
    }
  | { kind: 'replaced'; lotNo: string; result: ShipmentLotReplaceResult }
  | { kind: 'replaceRefused'; lotNo: string; notRejected: boolean }
  | { kind: 'unpicked'; lotNo: string; result: ShipmentLotUnpickResult }
  | { kind: 'unpickRefused'; lotNo: string; message: string | null };

interface PickResultProps {
  notice: PickNotice;
  itemOf: (itemId: number) => { itemCode: string; itemName: string } | undefined;
  uomOf: (uomId: number) => string;
  onRetry: (lotNo: string) => void;
}

const rejectionTitle = (rejection: Extract<PickNotice, { kind: 'rejected' }>['rejection']) =>
  rejection.kind === 'code'
    ? t.rejected[rejection.code]
    : rejection.kind === 'server'
      ? rejection.message
      : rejection.kind === 'failed'
        ? t.rejected.failed
        : rejection.kind === 'notFound'
          ? t.rejected.notFound
          : rejection.kind === 'outOfScope'
            ? t.rejected.outOfScope
            : t.rejected.NO_LINE_FOR_ITEM;

const SPLIT_TROUBLE = {
  offline: splitText.offlineTitle,
  wrong: splitText.wrongTitle,
  failed: splitText.failedTitle,
} as const;

const progressOf = (line: ShipmentRequestLine): string => {
  const tiles = lineTiles(line);

  if (tiles.kind === 'remaining') {
    return t.picked.remaining(line.lineNo, String(tiles.value));
  }

  return tiles.value > 0
    ? t.picked.reachedOver(line.lineNo, String(tiles.target), String(tiles.value))
    : t.picked.reached(line.lineNo, String(tiles.target));
};

export const PickResult = ({ notice, itemOf, uomOf, onRetry }: PickResultProps) => {
  if (notice.kind === 'picked') {
    const { pickedLot, line } = notice.result;
    const item = itemOf(line.itemId);
    const reached = lineTiles(line).kind === 'over';

    return (
      <section className="last-scan" data-kind="ok" aria-label={t.result.picked}>
        <p className="last-scan__bar">
          <Icon name="check_circle" size={22} />
          <span>{t.result.picked}</span>
          {reached ? <span className="last-scan__tag">{t.result.reached}</span> : null}
        </p>
        <div className="last-scan__body">
          <p className="last-scan__code">{item?.itemCode ?? line.itemCode}</p>
          <p className="last-scan__name">
            <FitName text={item?.itemName ?? line.itemName} min={13} />
          </p>
          <p className="last-scan__qty">
            {String(pickedLot.pickedQty)}
            <small>{uomOf(pickedLot.uomId)}</small>
          </p>
          <p data-full-lot={pickedLot.lotNo} className="last-scan__lot">
            {pickedLot.lotNo}
          </p>
          <p className="last-scan__note">{progressOf(line)}</p>
          {notice.result.otherWarehouseQty === undefined ||
          notice.result.otherWarehouseQty <= 0 ? null : (
            <>
              <p className="last-scan__note">
                {t.picked.lineWarehouseOnly(
                  line.lineNo,
                  line.warehouse?.warehouseName ?? t.warehouse.unassigned,
                )}
              </p>
              <p className="last-scan__note">
                {t.picked.otherWarehouseLeft(
                  String(notice.result.otherWarehouseQty),
                  uomOf(pickedLot.uomId),
                )}
              </p>
            </>
          )}
        </div>
      </section>
    );
  }

  if (notice.kind === 'duplicate') {
    return (
      <section className="last-scan" data-kind="duplicate" aria-label={t.result.duplicate}>
        <p className="last-scan__bar">
          <Icon name="info" size={22} />
          <span>{t.result.duplicate}</span>
        </p>
        <div className="last-scan__body">
          <p className="last-scan__why">{t.result.duplicateRow(notice.lineNo)}</p>
          <p data-full-lot={notice.lotNo} className="last-scan__lot">
            {notice.lotNo}
          </p>
        </div>
      </section>
    );
  }

  if (notice.kind === 'replaced') {
    const { line, nonconformanceNo, replacedLot } = notice.result;
    const tiles = lineTiles(line);

    return (
      <section className="last-scan" data-kind="ok" aria-label={t.result.replaced}>
        <p className="last-scan__bar">
          <Icon name="check_circle" size={22} />
          <span>{t.result.replaced}</span>
        </p>
        <div className="last-scan__body">
          <p data-full-lot={notice.lotNo} className="last-scan__why">
            {t.replace.done(notice.lotNo)}
          </p>
          {nonconformanceNo === null ? null : (
            <p className="last-scan__note">{t.replace.nonconformance(nonconformanceNo)}</p>
          )}
          {tiles.kind === 'remaining' ? (
            <p className="last-scan__note">
              {t.replace.receiveMore(line.lineNo, String(tiles.value), uomOf(replacedLot.uomId))}
            </p>
          ) : null}
        </div>
      </section>
    );
  }

  if (notice.kind === 'unpicked') {
    const { line, unpickedLot } = notice.result;
    const tiles = lineTiles(line);

    return (
      <section className="last-scan" data-kind="ok" aria-label={t.result.unpicked}>
        <p className="last-scan__bar">
          <Icon name="check_circle" size={22} />
          <span>{t.result.unpicked}</span>
        </p>
        <div className="last-scan__body">
          <p data-full-lot={notice.lotNo} className="last-scan__why">
            {t.unpick.done(notice.lotNo)}
          </p>
          {tiles.kind === 'remaining' ? (
            <p className="last-scan__note">
              {t.unpick.receiveMore(line.lineNo, String(tiles.value), uomOf(unpickedLot.uomId))}
            </p>
          ) : null}
        </div>
      </section>
    );
  }

  if (notice.kind === 'unpickRefused') {
    return (
      <section className="last-scan" data-kind="reject" aria-label={t.result.unpickRefused}>
        <p className="last-scan__bar">
          <Icon name="block" size={22} />
          <span>{t.result.unpickRefused}</span>
        </p>
        <div className="last-scan__body" role="alert">
          <p className="last-scan__why">
            {notice.message === null ? t.unpick.failed : t.unpick.refused}
          </p>
          <p data-full-lot={notice.lotNo} className="last-scan__lot">
            {notice.lotNo}
          </p>
          {notice.message === null ? null : <p className="last-scan__sub">{notice.message}</p>}
        </div>
      </section>
    );
  }

  if (notice.kind === 'replaceRefused') {
    const title = notice.notRejected ? t.replace.notRejected : t.replace.failed;

    return (
      <section className="last-scan" data-kind="reject" aria-label={t.result.replaceRefused}>
        <p className="last-scan__bar">
          <Icon name="block" size={22} />
          <span>{t.result.replaceRefused}</span>
        </p>
        <div className="last-scan__body" role="alert">
          <p className="last-scan__why">{title}</p>
          <p data-full-lot={notice.lotNo} className="last-scan__lot">
            {notice.lotNo}
          </p>
          {notice.notRejected ? (
            <p className="last-scan__sub">{t.replace.notRejectedDetail}</p>
          ) : null}
        </div>
      </section>
    );
  }

  if (notice.kind === 'splitPair') {
    const { lotNo, split, scanned, trouble } = notice;

    return (
      <section className="last-scan" data-kind="reject" aria-label={t.result.rejected}>
        <p className="last-scan__bar">
          <Icon name="block" size={22} />
          <span>{t.result.rejected}</span>
        </p>
        <div className="last-scan__body" role="alert" aria-label={t.rejected.LOT_SPLIT_UNCONFIRMED}>
          <p className="last-scan__why">{t.rejected.LOT_SPLIT_UNCONFIRMED}</p>
          <p data-full-lot={lotNo} className="last-scan__lot">
            {lotNo}
          </p>
          {trouble === null ? null : <p className="last-scan__sub">{SPLIT_TROUBLE[trouble]}</p>}
          <p className="picking__split-next">
            {scanned === 'child' ? splitText.needParentTitle : splitText.needChildTitle}
          </p>
          <PairTable split={split} scanned={scanned} confirmed={false} />
          <p className="last-scan__sub">{t.rejected.notPicked}</p>
        </div>
      </section>
    );
  }

  const { rejection } = notice;
  const title = rejectionTitle(rejection);

  return (
    <section className="last-scan" data-kind="reject" aria-label={t.result.rejected}>
      <p className="last-scan__bar">
        <Icon name="block" size={22} />
        <span>{t.result.rejected}</span>
      </p>
      <div className="last-scan__body" role="alert" aria-label={title}>
        <p className="last-scan__why">{title}</p>
        <p data-full-lot={notice.lotNo} className="last-scan__lot">
          {notice.lotNo}
        </p>
        {rejection.kind === 'code' &&
        rejection.code === 'LOT_TARGET_REACHED' &&
        notice.line !== null ? (
          <p className="last-scan__sub">
            {t.rejected.targetReachedDetail(
              notice.line.lineNo,
              String(notice.line.allocatedQty),
              String(notice.line.pickedQty),
            )}
          </p>
        ) : null}
        {rejection.kind === 'code' && rejection.code === 'LOT_ALREADY_RESERVED' ? (
          <p className="last-scan__sub">{t.rejected.reservedDetail}</p>
        ) : null}
        {rejection.kind === 'code' && rejection.code === 'LOT_SPLIT_UNCONFIRMED' ? (
          <p className="last-scan__sub">{t.rejected.splitUnconfirmedDetail}</p>
        ) : null}
        {rejection.kind === 'notFound' ? (
          <p className="last-scan__sub">{t.rejected.notFoundDetail}</p>
        ) : null}
        {rejection.kind === 'outOfScope' ? (
          <p className="last-scan__sub">{t.rejected.outOfScopeDetail}</p>
        ) : null}
        {rejection.kind === 'code' &&
        rejection.code === 'LOT_NOT_IN_LINE_WAREHOUSE' &&
        rejection.warehouses !== undefined &&
        rejection.warehouses.length > 0 ? (
          <p className="last-scan__sub">
            {t.rejected.lotWarehouses(
              rejection.warehouses
                .map((each) => t.rejected.lotWarehouse(each.warehouseName, each.plantName))
                .join(', '),
            )}
          </p>
        ) : null}
        {rejection.kind === 'code' && rejection.code === 'LINE_WAREHOUSE_UNAVAILABLE' ? (
          <p className="last-scan__sub">{t.rejected.lineWarehouseUnavailableDetail}</p>
        ) : null}
        {rejection.kind === 'failed' ? (
          <>
            <p className="last-scan__sub">{t.rejected.failedDetail}</p>
            <Button variant="outlined" onClick={() => onRetry(notice.lotNo)}>
              {t.rejected.retry}
            </Button>
          </>
        ) : (
          <p className="last-scan__sub">{t.rejected.notPicked}</p>
        )}
      </div>
    </section>
  );
};
