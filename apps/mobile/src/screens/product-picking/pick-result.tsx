import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { FitName } from '../../patterns/fit-name';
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

/** 방금 찍은 결과 칸에 서는 것 — 한 자리에 하나만. */
export type PickNotice =
  | { kind: 'picked'; result: ShipmentLotPickResult }
  /** 이 지시서에 이미 피킹한 LOT — 서버에 보내지 않고 몇 번 라인인지 알린다. */
  | { kind: 'duplicate'; lotNo: string; lineNo: number }
  | {
      kind: 'rejected';
      lotNo: string;
      line: ShipmentRequestLine | null;
      rejection: PickRejection | { kind: 'notFound' | 'noLine' | 'outOfScope' };
    }
  | { kind: 'replaced'; lotNo: string; result: ShipmentLotReplaceResult }
  | { kind: 'replaceRefused'; lotNo: string; notRejected: boolean }
  /** 피킹 빼기(omf-all-around#403). 물린 이유는 서버 문구 — 없으면(연결 실패) 다시 누르라고 한다. */
  | { kind: 'unpicked'; lotNo: string; result: ShipmentLotUnpickResult }
  | { kind: 'unpickRefused'; lotNo: string; message: string | null };

interface PickResultProps {
  notice: PickNotice;
  itemOf: (itemId: number) => { itemCode: string; itemName: string } | undefined;
  uomOf: (uomId: number) => string;
  /** 전송 실패 칸의 [다시 시도] — 그 LOT 을 같은 멱등 키로 다시 보낸다. */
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

/** 라인이 채워진 정도 한 줄 — 「라인 1 남음 60」 · 「라인 1 목표 100 을 채웠습니다」. */
const progressOf = (line: ShipmentRequestLine): string => {
  const tiles = lineTiles(line);

  if (tiles.kind === 'remaining') {
    return t.picked.remaining(line.lineNo, String(tiles.value));
  }

  return tiles.value > 0
    ? t.picked.reachedOver(line.lineNo, String(tiles.target), String(tiles.value))
    : t.picked.reached(line.lineNo, String(tiles.target));
};

/**
 * 방금 찍은 결과 칸(사용자 지시 2026-11-20, 입하 등록 시안 A 와 같은 모양) — 피킹됨 초록 · 이미 피킹함 회색 ·
 * 피킹 안 됨 빨강. LOT 번호는 줄이지 않고 전체를 보인다(라벨과 대조).
 */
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
          <p className="last-scan__lot">{pickedLot.lotNo}</p>
          <p className="last-scan__note">{progressOf(line)}</p>
          {/*
           * 두 창고에 걸친 LOT — 줄 창고 몫만 집었고 다른 창고 몫은 그대로 남는다(피처 012 Edge · otherWarehouseQty).
           */}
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
          <p className="last-scan__lot">{notice.lotNo}</p>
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
          <p className="last-scan__why">{t.replace.done(notice.lotNo)}</p>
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
          <p className="last-scan__why">{t.unpick.done(notice.lotNo)}</p>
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
          <p className="last-scan__why">{notice.message === null ? t.unpick.failed : t.unpick.refused}</p>
          <p className="last-scan__lot">{notice.lotNo}</p>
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
          <p className="last-scan__lot">{notice.lotNo}</p>
          {notice.notRejected ? (
            <p className="last-scan__sub">{t.replace.notRejectedDetail}</p>
          ) : null}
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
        <p className="last-scan__lot">{notice.lotNo}</p>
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
        {/* 피처 012 — 줄 창고에 없는 LOT 은 LOT 이 있는 창고(공장)를 다 적는다(FR-012 · US2-5). */}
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
