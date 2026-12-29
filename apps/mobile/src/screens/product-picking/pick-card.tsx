import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { locationNameOrCode } from '../../patterns/location-label';
import { CardReason, QtyTotal, WorkCard, type WorkStatus } from '../../patterns/work-card';
import type { ConfirmFailure, SplitRole } from '../product-lot-split-confirm/confirm';
import { PairTable } from '../product-lot-split-confirm/pair-table';
import type { ProductLotSplit } from '../product-lot-split-confirm/queries';
import { firstPlaceOf, type PickPlaces } from './places';
import {
  lineTiles,
  type PickRejection,
  type ShipmentLotPickResult,
  type ShipmentLotReplaceResult,
  type ShipmentLotUnpickResult,
  type ShipmentRequestLine,
  type ShipmentRequestLot,
} from './picking';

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
  | { kind: 'duplicate'; lotNo: string; line: ShipmentRequestLine }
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

interface PickCardProps {
  pending: { title: string; lotNo: string | null } | null;
  notice: PickNotice | null;
  nextLine: ShipmentRequestLine | null;
  closing: { title: string; detail: string } | null;
  itemOf: (line: ShipmentRequestLine) => { itemCode: string; itemName: string };
  placesOf: (line: ShipmentRequestLine) => PickPlaces;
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

const lotPlaceOf = (lot: ShipmentRequestLot | undefined): string | null => {
  const portion = lot?.portions[0];

  if (portion === undefined) return null;
  if (portion.locationSystemRoleCode === 'PUTAWAY_STAGING') return t.lot.staging;

  return portion.locationCode === null || portion.locationCode === undefined
    ? null
    : locationNameOrCode({
        locationCode: portion.locationCode,
        aliasName: portion.locationAliasName,
      });
};

const rejectionDetailsOf = ({
  rejection,
  line,
}: Extract<PickNotice, { kind: 'rejected' }>): string | null => {
  switch (rejection.kind) {
    case 'notFound':
      return t.rejected.notFoundDetail;
    case 'outOfScope':
      return t.rejected.outOfScopeDetail;
    case 'failed':
      return t.rejected.failedDetail;
    case 'code':
      switch (rejection.code) {
        case 'LOT_TARGET_REACHED':
          return line === null
            ? null
            : t.rejected.targetReachedDetail(String(line.allocatedQty), String(line.pickedQty));
        case 'LOT_ALREADY_RESERVED':
          return t.rejected.reservedDetail;
        case 'LOT_SPLIT_UNCONFIRMED':
          return t.rejected.splitUnconfirmedDetail;
        case 'LINE_WAREHOUSE_UNAVAILABLE':
          return t.rejected.lineWarehouseUnavailableDetail;
        case 'LOT_NOT_IN_LINE_WAREHOUSE':
          return rejection.warehouses === undefined || rejection.warehouses.length === 0
            ? null
            : t.rejected.lotWarehouses(
                rejection.warehouses
                  .map((each) => t.rejected.lotWarehouse(each.warehouseName, each.plantName))
                  .join(', '),
              );
        default:
          return null;
      }
    default:
      return null;
  }
};

export const PickCard = ({
  pending,
  notice,
  nextLine,
  closing,
  itemOf,
  placesOf,
  uomOf,
  onRetry,
}: PickCardProps) => {
  const lineCard = (
    label: string,
    status: WorkStatus,
    line: ShipmentRequestLine,
    { place, now, idle = false }: { place: string | null; now?: string; idle?: boolean },
  ) => {
    const { itemCode, itemName } = itemOf(line);
    const tiles = lineTiles(line);

    return (
      <WorkCard
        label={label}
        status={status}
        item={{ code: itemCode, name: itemName, place, pack: now }}
      >
        <QtyTotal
          progress={{
            done: String(tiles.picked),
            total: String(tiles.target),
            unitName: uomOf(line.uomId),
          }}
          idle={idle}
        />
      </WorkCard>
    );
  };

  if (pending !== null) {
    return (
      <WorkCard label={pending.title} status={{ tone: 'idle', title: pending.title }} item={null}>
        <CardReason reason={pending.lotNo ?? ''} />
      </WorkCard>
    );
  }

  if (notice === null) {
    if (nextLine !== null) {
      return lineCard(t.scan.prompt, { tone: 'idle', title: t.scan.prompt }, nextLine, {
        place: firstPlaceOf(placesOf(nextLine)),
        idle: true,
      });
    }

    const status: WorkStatus =
      closing === null
        ? { tone: 'idle', title: t.scan.prompt }
        : { tone: 'success', title: closing.title, details: [closing.detail] };

    return <WorkCard label={closing?.title ?? t.scan.prompt} status={status} item={null} />;
  }

  switch (notice.kind) {
    case 'picked': {
      const { pickedLot, line, otherWarehouseQty = 0 } = notice.result;
      const tiles = lineTiles(line);
      const uom = uomOf(line.uomId);
      const over = tiles.kind === 'over' && tiles.value > 0;

      return lineCard(
        t.result.picked,
        {
          tone: over && closing === null ? 'warning' : 'success',
          title:
            closing?.title ?? (tiles.kind === 'over' ? t.result.reached : t.result.pickedTitle),
          details: [
            over ? t.result.over(String(tiles.value), uom) : null,
            otherWarehouseQty > 0
              ? t.picked.otherWarehouseLeft(String(otherWarehouseQty), uomOf(pickedLot.uomId))
              : null,
            closing?.detail ?? null,
          ],
        },
        line,
        {
          place: lotPlaceOf(pickedLot),
          now: t.result.now(String(pickedLot.pickedQty), uomOf(pickedLot.uomId)),
        },
      );
    }
    case 'duplicate':
      return lineCard(
        t.result.duplicate,
        { tone: 'warning', title: t.result.duplicate },
        notice.line,
        {
          place: lotPlaceOf(notice.line.lots.find((lot) => lot.lotNo === notice.lotNo)),
          idle: true,
        },
      );
    case 'replaced': {
      const { line, nonconformanceNo } = notice.result;

      return lineCard(
        t.result.replaced,
        {
          tone: 'success',
          title: t.replace.done(notice.lotNo),
          details: [nonconformanceNo === null ? null : t.replace.nonconformance(nonconformanceNo)],
        },
        line,
        { place: firstPlaceOf(placesOf(line)) },
      );
    }
    case 'unpicked':
      return lineCard(
        t.result.unpicked,
        { tone: 'success', title: t.unpick.done(notice.lotNo) },
        notice.result.line,
        { place: firstPlaceOf(placesOf(notice.result.line)) },
      );
    case 'unpickRefused':
      return (
        <WorkCard
          label={t.result.unpickRefused}
          status={{ tone: 'error', title: t.unpick.refused }}
          item={null}
        >
          <CardReason reason={notice.message ?? t.unpick.failed} lotNo={notice.lotNo} />
        </WorkCard>
      );
    case 'replaceRefused':
      return (
        <WorkCard
          label={t.result.replaceRefused}
          status={{ tone: 'error', title: t.replace.notRejected }}
          item={null}
        >
          <CardReason
            reason={notice.notRejected ? t.replace.notRejectedDetail : t.replace.failed}
            lotNo={notice.lotNo}
          />
        </WorkCard>
      );
    case 'splitPair':
      return (
        <WorkCard
          label={t.rejected.LOT_SPLIT_UNCONFIRMED}
          status={{
            tone: 'error',
            title: t.rejected.notPicked,
            details: [notice.trouble === null ? null : SPLIT_TROUBLE[notice.trouble]],
          }}
          item={null}
        >
          <CardReason reason={t.rejected.LOT_SPLIT_UNCONFIRMED}>
            <p className="picking__split-next">
              {notice.scanned === 'child' ? splitText.needParentTitle : splitText.needChildTitle}
            </p>
            <PairTable split={notice.split} scanned={notice.scanned} confirmed={false} />
          </CardReason>
        </WorkCard>
      );
    case 'rejected': {
      const title = rejectionTitle(notice.rejection);
      const detail = rejectionDetailsOf(notice);

      return (
        <WorkCard
          label={title}
          status={{ tone: 'error', title: t.rejected.notPicked }}
          item={null}
          action={
            notice.rejection.kind === 'failed' ? (
              <Button
                className="picking__retry"
                variant="outlined"
                size="sm"
                onClick={() => {
                  onRetry(notice.lotNo);
                }}
              >
                {t.rejected.retry}
              </Button>
            ) : undefined
          }
        >
          <CardReason reason={title} lotNo={notice.lotNo}>
            {detail === null ? null : <p>{detail}</p>}
          </CardReason>
        </WorkCard>
      );
    }
  }
};
