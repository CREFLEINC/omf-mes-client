import { AlertBanner, EmptyState, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState } from 'react';

import { Button } from '../../patterns/button';
import { playErrorTone } from '../../patterns/error-tone';
import { FitName } from '../../patterns/fit-name';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { toApiError } from '../../patterns/request';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import { placeOf, useReferenceNames, type ReferenceNames, type ReferenceState } from './lookups';
import { useLoadFailure } from '../../patterns/load-failure';
import { useLotBalances, useLotHolds, type InventoryBalance, type LotHold } from './queries';
import { byOnHandDesc } from './sort';
import './screen.css';

const t = messages.materialLocation;
const reference = messages.common.reference;

const referenceLabel = (state: ReferenceState): string => {
  switch (state.kind) {
    case 'named':
      return state.label;
    case 'empty':
      return reference.empty;
    case 'unknown':
      return reference.unknown;
    case 'loading':
      return reference.loading;
    case 'failed':
      return reference.failed;
  }
};

/** 수량 — 천 단위 쉼표. 소수는 있는 만큼만. */
const qtyText = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 6 });

/*
 * 잔액은 위치 하나에 여러 줄이 올 수 있다 — 계약이 소유 구분을 어떤 축에서도 합치지
 * 않고 품질·재고 상태도 유일축에 남는다. 위치까지만으로 키를 만들면 줄이 겹친다.
 * groupBy 로 묶인 줄에는 식별자가 없어 축을 이어 붙인다.
 */
const balanceKey = (balance: InventoryBalance): string =>
  [
    balance.warehouseId,
    balance.locationId,
    balance.lotId,
    balance.itemId,
    balance.qualityStatusCode,
    balance.inventoryStatusCode,
    balance.ownershipTypeCode,
    balance.ownerPartnerId,
  ]
    .map((axis) => String(axis))
    .join('/');

/** 창고별 묶음 — 줄의 차례(보유 많은 순)는 그대로 두고, 같은 창고의 줄을 한 묶음으로 모은다. */
const byWarehouse = (
  balances: InventoryBalance[],
): { warehouseId: number | null; rows: InventoryBalance[] }[] => {
  const groups: { warehouseId: number | null; rows: InventoryBalance[] }[] = [];

  for (const balance of balances) {
    const warehouseId = balance.warehouseId ?? null;
    const group = groups.find((each) => each.warehouseId === warehouseId);

    if (group === undefined) {
      groups.push({ warehouseId, rows: [balance] });
    } else {
      group.rows.push(balance);
    }
  }

  return groups;
};

/** 위치 칸에 적을 것 — 앞(크게) · 뒤(작게). 코드가 실려 오지 않은 줄은 이름 풀이의 상태 문구를 그대로 쓴다. */
const placeTextOf = (
  balance: InventoryBalance,
  names: ReferenceNames,
): { main: string; sub: string | null } => {
  const place =
    balance.locationCode === null || balance.locationCode === undefined
      ? { main: referenceLabel(names.location(balance.locationId)), sub: null }
      : placeOf(balance.locationCode, balance.locationName);

  /* LOT 단위로 나뉘지 않는 잔액이라는 것은 뒤에 덧붙인다 — 없다는 뜻이 아니다. */
  return balance.lotId === null || balance.lotId === undefined
    ? { main: place.main, sub: [place.sub, t.lot.noLot].filter((each) => each !== null).join(' ') }
    : place;
};

/**
 * 위치 표 — 창고 이름 한 줄 아래에 위치 · 보유 · 가용(PDA 사용성 점검 2-5). 전에는 위치마다 카드 한 장이라
 * 한 곳만 있어도 화면을 넘겼다. 위치가 이 화면의 답이라 그 칸만 크고 굵게 세운다. 예약 칸은 예약된 수량이
 * 있을 때만 둔다 - 늘 두면 위치 칸이 좁아져 위치 코드가 작아진다.
 */
const LocationTable = ({
  balances,
  names,
}: {
  balances: InventoryBalance[];
  names: ReferenceNames;
}) => {
  const reserved = balances.some((each) => each.reservedQty !== 0);

  return (
    <div className="material-location__box">
      <table className="material-location__table">
        <thead>
          <tr>
            <th scope="col">{t.location.title}</th>
            <th scope="col" data-align="end">
              {t.quantity.onHand}
            </th>
            <th scope="col" data-align="end">
              {t.quantity.available}
            </th>
            {reserved ? (
              <th scope="col" data-align="end">
                {t.quantity.reserved}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {byWarehouse(balances).map((group) => (
            <Fragment key={String(group.warehouseId)}>
              <tr className="material-location__warehouse">
                <th scope="colgroup" colSpan={reserved ? 4 : 3}>
                  {referenceLabel(names.warehouse(group.warehouseId))}
                </th>
              </tr>
              {group.rows.map((balance) => {
                const depleted = balance.onHandQty === 0;
                const place = placeTextOf(balance, names);

                return (
                  <tr key={balanceKey(balance)} data-depleted={depleted ? 'true' : undefined}>
                    <td className="material-location__place">
                      <div className="material-location__place-line">
                        <FitName
                          className={
                            place.sub === null || place.sub === t.lot.noLot
                              ? 'material-location__place-main'
                              : 'material-location__place-main material-location__place-main--name'
                          }
                          text={place.main}
                          min={11}
                          lines={1}
                          plain
                        />
                        {place.sub === null ? null : <small>{place.sub}</small>}
                      </div>
                    </td>
                    <td
                      className="material-location__num"
                      data-negative={balance.onHandQty < 0 ? 'true' : undefined}
                    >
                      {depleted ? (
                        t.location.depleted
                      ) : (
                        <>
                          {qtyText(balance.onHandQty)}
                          <small>{referenceLabel(names.uom(balance.uomId))}</small>
                        </>
                      )}
                    </td>
                    <td className="material-location__num">{qtyText(balance.availableQty)}</td>
                    {reserved ? (
                      <td className="material-location__num">{qtyText(balance.reservedQty)}</td>
                    ) : null}
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const HoldBanner = ({ holds, names }: { holds: LotHold[]; names: ReferenceNames }) => (
  <AlertBanner variant="warning" title={t.hold.title}>
    {holds.map((hold) => (
      <p key={hold.lotHoldId}>
        {hold.holdQty === null || hold.holdQty === undefined
          ? t.hold.wholeLot
          : t.hold.quantity(`${String(hold.holdQty)} ${referenceLabel(names.uom(hold.uomId))}`)}
        {hold.releaseCondition === null || hold.releaseCondition === undefined
          ? null
          : ` · ${t.hold.releaseCondition(hold.releaseCondition)}`}
      </p>
    ))}
  </AlertBanner>
);

export const MaterialLocationScreen = () => {
  const [code, setCode] = useState<string | null>(null);
  /* 같은 라벨을 다시 스캔한 것도 한 회차다 — 신호는 스캔마다 한 번 낸다. */
  const [scanSeq, setScanSeq] = useState(0);

  /*
   * 번호 형식으로 미리 막지 않는다 — 읽은 값 그대로 묻고, 없으면 읽은 값을 보인다. 전에는 다섯 칸 형식만 받아
   * 분할 LOT(…|0001-S1) 라벨이 「형식이 아닙니다」로 막혔다. 등록된 번호인지는 조회가 안다.
   */
  const accept = (value: string) => {
    const read = value.trim();

    if (read === '') {
      return;
    }

    setCode(read);
    setScanSeq((seq) => seq + 1);
  };

  useScreenTitle(t.title);

  const failureText = useLoadFailure();
  const scanField = useScanField({ onScan: accept });

  const lot = useScannedLot(code);
  const lotId = lot.data?.lotId ?? null;
  /** 대기 · 폐기 자재 관리 LOT 은 위치가 없는 것이 맞다 — 「위치 없음」 대신 그 까닭을 말한다(US1-6). */
  const lifecycleNotice = lifecycleNoticeOf(lot.data);
  const balances = useLotBalances(lotId);
  const holds = useLotHolds(lotId);
  const names = useReferenceNames(balances.data ?? [], lot.data?.itemId);
  const queryClient = useQueryClient();

  const errors = [lot.error, balances.error, holds.error].filter((error) => error !== null);
  const failed = errors.length > 0;
  const unreachable = errors.some((error) => toApiError(error).kind === 'network');
  // 실패한 조회를 이유로 끄지 않는다. 나머지가 도착하는 동안 화면이 빈 채로 남는다.
  const pending = code !== null && (lot.isPending || (lotId !== null && balances.isPending));
  const notFound = !pending && !failed && lot.data === null;

  /*
   * 확인 못 한 보류를 조용히 지나가면 묶인 자재가 자유 재고로 읽힌다. 잔액보다 늦게
   * 오는 구간이 있어 도착 여부까지 세 갈래로 가른다.
   */
  const holdState = holds.isSuccess ? 'known' : holds.isError ? 'failed' : 'checking';

  /*
   * 스캔 결과를 소리 · 진동으로도 알린다(PDA 사용성 점검 2-1) — 선반을 보며 스캔하는 사람은 화면을 보고 있지 않다.
   * 재고가 있는 위치를 찾았으면 받아들였다는 소리, LOT 은 있는데 재고가 있는 위치가 없으면 확인하라는 소리,
   * 없는 LOT 이거나 조회하지 못했으면 실패음이다.
   */
  const signaledSeq = useRef(0);
  const lotMissed = lot.isError || balances.isError || lot.data === null;
  const stocked =
    lot.data === null || lot.data === undefined || !balances.isSuccess
      ? null
      : lifecycleNotice === null && balances.data.some((each) => each.onHandQty > 0);

  useEffect(() => {
    if (code === null || signaledSeq.current === scanSeq) {
      return;
    }

    if (lotMissed) {
      signaledSeq.current = scanSeq;
      playErrorTone();
      return;
    }

    if (stocked !== null) {
      signaledSeq.current = scanSeq;
      signal(stocked ? 'confirm' : 'warn');
    }
  }, [code, lotMissed, scanSeq, stocked]);

  // 이름 해석까지 함께 되살린다. 이 버튼이 화면의 유일한 복구 수단이다.
  const retry = () => {
    void queryClient.refetchQueries({ predicate: (query) => query.state.status === 'error' });
  };

  const found = lot.data ?? null;
  const itemName = found === null ? null : names.itemName(found.itemId);
  const rows = byOnHandDesc(balances.data ?? []);

  return (
    <div className="material-location">
      {/*
       * 스캔 칸은 다른 화면과 같은 맨 위 구역 하나다 — 결과를 보는 중에도 계속 받아, 다음 자재를 스캔하면 그 결과로
       * 바뀐다. 전에는 글자 칸 모양이었고 바닥의 [다음 스캔]을 눌러야 다음으로 넘어갔다.
       */}
      <ScanZone
        field={scanField}
        label={t.scan.label}
        prompt={t.scan.placeholder}
        error={notFound ? t.notFound(code ?? '') : undefined}
        standby={code !== null}
        /* 스캐너가 못 읽는 라벨이 있다. 손으로 넣는 길은 구역 아래 아이콘(공유계약 D-3). */
        tools={
          <IconButton
            icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
            size="lg"
            aria-label={scanField.manual ? t.scan.manualSubmit : t.scan.manualEntry}
            onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
          />
        }
      />

      {unreachable ? (
        <EmptyState
          live
          title={t.offline.title}
          description={t.offline.description}
          action={
            <Button variant="outlined" onClick={retry}>
              {t.offline.retry}
            </Button>
          }
        />
      ) : null}

      {failed && !unreachable ? (
        <AlertBanner
          variant="error"
          title={t.loadFailed.title}
          action={
            <Button variant="text" onClick={retry}>
              {t.loadFailed.retry}
            </Button>
          }
        />
      ) : null}

      {pending ? <p role="status">{t.loading}</p> : null}

      {found === null ? null : (
        <>
          <TaskHeader
            fields={[
              {
                label: t.head.item,
                value: referenceLabel(names.item(found.itemId)),
                strong: true,
              },
              ...(itemName === null
                ? []
                : [{ label: t.head.itemName, value: itemName, caption: true }]),
            ]}
          >
            {/* LOT 번호는 글자를 줄여서라도 한 줄에 다 보인다 - 꺾이면 라벨과 대조할 때 자릿수를 잘못 센다. */}
            <p className="material-location__lot">
              <Icon name="qr_code_2" size={16} />
              <span className="material-location__hidden">{t.head.lotNo}</span>
              <FitName text={found.lotNo} min={9} lines={1} whole plain />
            </p>
          </TaskHeader>
          {lifecycleNotice === null ? null : (
            <AlertBanner variant="error" title={lifecycleNotice} />
          )}
          {holdState === 'checking' ? <AlertBanner variant="info" title={t.hold.checking} /> : null}
          {holdState === 'failed' ? (
            <AlertBanner variant="warning" title={t.hold.unconfirmed}>
              {failureText(holds.error, t.hold.unconfirmedDescription, {
                caution: t.hold.unconfirmedCaution,
              })}
            </AlertBanner>
          ) : null}
          {holds.data !== undefined && holds.data.length > 0 ? (
            <HoldBanner holds={holds.data} names={names} />
          ) : null}
          {lifecycleNotice === null && balances.isSuccess && rows.length === 0 ? (
            <EmptyState
              live
              title={t.location.emptyTitle}
              description={t.location.emptyDescription}
            />
          ) : null}
          {rows.length === 0 ? null : (
            <section className="material-location__places" aria-label={t.location.title}>
              <h2 className="material-location__title">
                {t.location.title}{' '}
                <span className="material-location__total">{t.location.total(rows.length)}</span>
              </h2>
              <LocationTable balances={rows} names={names} />
              {rows.some((each) => each.onHandQty < 0) ? (
                <p className="material-location__negative">{t.quantity.negativeNotice}</p>
              ) : null}
            </section>
          )}
        </>
      )}
    </div>
  );
};
