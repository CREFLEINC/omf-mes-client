import {
  AlertBanner,
  Button,
  type Column,
  Icon,
  Radio,
  RadioGroup,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { runRequest } from '../../patterns/request';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import {
  codeName,
  useLotHoldReasonOptions as useHoldReasonNames,
  useLotStatusOptions,
} from '../lot-status-history/options';
import { useUomCodeOf, withUom } from '../lot-status-history/uoms';
import type { LotStatusCandidate } from './candidate';
import { CreateHoldExecution } from './create-hold-execution';
import { ReleaseHoldExecution } from './release-hold-execution';
import { formatPlantDateTime } from '../../patterns/plant-time';

type Transition = components['schemas']['LotStatusTransition'];
type LotHold = components['schemas']['LotHold'];
type Client = ApiClient['client'];
const t = messages.lotStatusTransition.preparation;
const OPEN_HOLD_PAGE_SIZE = 50;

export const lotHoldDetailPath = (lotHoldId: number): `/quality/lot-holds/${number}` =>
  `/quality/lot-holds/${lotHoldId}`;
const transitionKey = (value: Transition): string =>
  `${value.actionCode}:${value.targetLotStatusCode}`;
const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
const formatQty = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);

const PreparationPane = ({ children }: { children?: ReactNode }) => (
  <div className="lot-status-transition-preparation" role="group" aria-label={t.pane}>
    {children}
  </div>
);

const useTransitions = (lotId: number, enabled: boolean) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['lot-status-transition', 'transitions', lotId],
    enabled,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/lot-status-transitions', { params: { query: { lotId } } }),
      ),
  });
};

const fetchOpenHolds = async (client: Client, lotId: number): Promise<{ items: LotHold[] }> => {
  const requestPage = (page: number) =>
    runRequest(() =>
      client.GET('/quality/lot-holds', {
        params: {
          query: {
            lotId,
            open: true,
            size: OPEN_HOLD_PAGE_SIZE,
            ...(page > 1 ? { page } : {}),
          },
        },
      }),
    );
  const first = await requestPage(1);
  const unique = new Map(first.items.map((item) => [item.lotHoldId, item]));
  if (unique.size >= first.page.total) return { items: [...unique.values()] };
  if (!Number.isFinite(first.page.size) || first.page.size < 1)
    throw new Error('열린 보류 전체 목록의 쪽 크기를 확인할 수 없습니다.');

  const totalPages = Math.ceil(first.page.total / first.page.size);
  for (let page = 2; page <= totalPages; page += 1) {
    const next = await requestPage(page);
    next.items.forEach((item) => unique.set(item.lotHoldId, item));
  }
  if (unique.size < first.page.total) throw new Error('열린 보류 전체 목록을 완성하지 못했습니다.');

  return { items: [...unique.values()] };
};

const useOpenHolds = (lotId: number, enabled: boolean) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['lot-status-transition', 'open-holds', lotId],
    enabled,
    queryFn: () => fetchOpenHolds(client, lotId),
  });
};

const useHoldDetail = (lotHoldId: number | null, enabled: boolean) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['lot-status-transition', 'hold-detail', lotHoldId],
    enabled: enabled && lotHoldId !== null,
    queryFn: () => {
      if (lotHoldId === null) throw new Error('보류를 고르기 전에는 상세를 조회하지 않습니다.');
      return runRequest(() =>
        client.GET('/quality/lot-holds/{lotHoldId}', { params: { path: { lotHoldId } } }),
      );
    },
  });
};

export interface LotStatusTransitionPreparationProps {
  lot: LotStatusCandidate;
  onConfirmationChange?: (pinned: boolean) => void;
}

export const LotStatusTransitionPreparation = ({
  lot,
  onConfirmationChange,
}: LotStatusTransitionPreparationProps) => {
  const { etags } = useApiClient();
  const noteId = useId();
  const [confirmationPinned, setConfirmationPinned] = useState(false);
  const changeConfirmation = useCallback(
    (pinned: boolean): void => {
      setConfirmationPinned(pinned);
      onConfirmationChange?.(pinned);
    },
    [onConfirmationChange],
  );
  const transitions = useTransitions(lot.lotId, !confirmationPinned);
  const statuses = useLotStatusOptions();
  const holdReasons = useHoldReasonNames();
  const uomCodeOf = useUomCodeOf();
  const holdQtyText = (item: LotHold): string =>
    item.holdQty !== undefined && item.holdQty !== null
      ? withUom(formatQty(item.holdQty), uomCodeOf(item.uomId ?? null))
      : lot.onHandQty !== undefined
        ? withUom(formatQty(lot.onHandQty), uomCodeOf(lot.uomId ?? null))
        : t.holds.full;
  const [selectedTransitionKey, setSelectedTransitionKey] = useState<string | null>(null);
  const [autoSelectOwner, setAutoSelectOwner] = useState<string | null>(null);
  const [selectedHoldId, setSelectedHoldId] = useState<number | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const allowed = transitions.data?.transitions.filter((item) => item.allowed) ?? [];
  const selectedTransition = allowed.find((item) => transitionKey(item) === selectedTransitionKey);
  const isCreate = selectedTransition?.actionCode === 'CREATE_HOLD';
  const isRelease = selectedTransition?.actionCode === 'RELEASE_HOLD';
  const holds = useOpenHolds(lot.lotId, isRelease && !confirmationPinned);
  const holdsData =
    confirmationPinned || (!holds.isFetching && !holds.isError) ? holds.data : undefined;
  const automaticHoldId =
    holdsData?.items.length === 1 ? (holdsData.items[0]?.lotHoldId ?? null) : null;
  const selectedHold = holdsData?.items.find((item) => item.lotHoldId === selectedHoldId);

  useEffect(() => {
    if (confirmationPinned || !isRelease || holdsData === undefined) return;
    if (autoSelectOwner === selectedTransitionKey) {
      setAutoSelectOwner(null);
      setSelectedHoldId(automaticHoldId);
    } else if (selectedHoldId !== null && selectedHold === undefined) {
      setSelectedHoldId(null);
    }
  }, [
    autoSelectOwner,
    automaticHoldId,
    confirmationPinned,
    holdsData,
    isRelease,
    selectedHold,
    selectedHoldId,
    selectedTransitionKey,
  ]);

  const detail = useHoldDetail(
    isRelease ? (selectedHold?.lotHoldId ?? null) : null,
    !confirmationPinned,
  );
  const detailData =
    confirmationPinned || (!detail.isFetching && !detail.isError) ? detail.data : undefined;
  const token =
    selectedHold === undefined || detailData === undefined
      ? undefined
      : etags.ifMatch(lotHoldDetailPath(selectedHold.lotHoldId));
  const chooseTransition = (value: string): void => {
    if (confirmationPinned) return;
    const next = allowed.find((item) => transitionKey(item) === value);
    setSelectedTransitionKey(value);
    setAutoSelectOwner(next?.actionCode === 'RELEASE_HOLD' ? value : null);
    setSelectedHoldId(null);
    setReviewing(false);
  };
  const clearExecutionOwner = (): void => {
    setSelectedTransitionKey(null);
    setAutoSelectOwner(null);
    setSelectedHoldId(null);
    setReviewing(false);
  };
  const refreshPreparation = (): void => {
    void transitions.refetch();
    if (isRelease) {
      void holds.refetch();
      void detail.refetch();
    }
  };
  const reloadExecutionOwner = (): void => {
    refreshPreparation();
    clearExecutionOwner();
  };
  const targetLabel = (code: string): string =>
    statuses.data?.items.find((item) => item.code === code)?.label ?? code;
  const toggleHold = (lotHoldId: number): void => {
    if (confirmationPinned) return;
    setAutoSelectOwner(null);
    setReviewing(false);
    setSelectedHoldId((current) => (current === lotHoldId ? null : lotHoldId));
  };
  const holdColumns: Column<LotHold>[] = [
    {
      key: 'reason',
      header: t.holds.reason,
      width: '200px',
      render: (item) => (
        <button
          type="button"
          className={ROW_PICK_CLASS}
          disabled={confirmationPinned}
          aria-pressed={selectedHoldId === item.lotHoldId}
          onClick={() => toggleHold(item.lotHoldId)}
        >
          {codeName(holdReasons.data?.items, item.reasonCode)}
        </button>
      ),
    },
    {
      key: 'heldAt',
      header: t.holds.heldAt,
      align: 'center',
      width: '170px',
      render: (item) => (
        <time className="lot-status-transition-nowrap" dateTime={item.heldAt}>
          {formatDateTime(item.heldAt)}
        </time>
      ),
    },
    {
      key: 'quantity',
      header: t.holds.quantity,
      align: 'end',
      width: '130px',
      render: (item) => <span className="lot-status-transition-nowrap">{holdQtyText(item)}</span>,
    },
  ];
  const orderedHoldColumns = useColumnOrder(
    'omf-mes:lot-status-transition:holds:order',
    holdColumns,
  );
  const resizableHolds = useColumnWidths(
    'omf-mes:lot-status-transition:holds',
    orderedHoldColumns,
    {
      fitContent: true,
    },
  );
  const fitHolds = useFitColumns(resizableHolds.columns);

  const choiceTitle = <span className="lot-status-transition-line-title">{t.lineTitle}</span>;
  if (transitions.isFetching && !confirmationPinned)
    return (
      <PreparationPane>
        <div className="lot-status-transition-choice">
          {choiceTitle}
          <div className="lot-status-transition-line-loading" role="status" aria-label={t.loading}>
            <SkeletonText lines={1} />
          </div>
        </div>
      </PreparationPane>
    );
  if (transitions.isError && !confirmationPinned)
    return (
      <PreparationPane>
        <AlertBanner
          variant="error"
          title={t.failed}
          action={<Button onClick={() => void transitions.refetch()}>{t.retry}</Button>}
        />
      </PreparationPane>
    );
  if (allowed.length === 0)
    return (
      <PreparationPane>
        <div className="lot-status-transition-choice">
          {choiceTitle}
          <span className="lot-status-transition-blocked">{t.blocked}</span>
          <span className="lot-status-transition-blocked-note">
            <Icon name="info" size={18} aria-hidden />
            <span>{transitions.data?.note ?? t.noTransition}</span>
          </span>
        </div>
      </PreparationPane>
    );

  let preparation: string | null = null;
  if (isCreate) {
    preparation = Number.isSafeInteger(lot.versionNo) ? null : t.notes.lockUnknown;
  } else if (isRelease) {
    preparation = holds.isFetching
      ? t.notes.holdsLoading
      : holds.isError
        ? t.notes.holdsFailed
        : holdsData?.items.length === 0
          ? t.notes.holdsEmpty
          : detail.isFetching
            ? t.notes.detailLoading
            : detail.isError
              ? t.notes.detailFailed
              :
                (selectedHold !== undefined && token !== undefined) || selectedHold === undefined
                ? null
                : t.notes.lockUnknown;
  }

  const canReview = isCreate
    ? lot.versionNo !== undefined && Number.isSafeInteger(lot.versionNo)
    : isRelease && selectedHold !== undefined && detailData !== undefined && token !== undefined;
  const reviewOpen = reviewing && canReview;

  return (
    <PreparationPane>
      <div className="lot-status-transition-choice">
        {choiceTitle}
        <RadioGroup
          name={`lot-status-transition-${String(lot.lotId)}`}
          orientation="horizontal"
          value={selectedTransitionKey ?? ''}
          disabled={confirmationPinned}
          aria-label={t.choiceLabel}
          onChange={chooseTransition}
        >
          {allowed.map((item) => (
            <Radio key={transitionKey(item)} value={transitionKey(item)}>
              {targetLabel(item.targetLotStatusCode)}
            </Radio>
          ))}
        </RadioGroup>
        {(!reviewOpen || isRelease) && (
          <Button
            className="lot-status-transition-review"
            variant="filled"
            disabled={!canReview}
            aria-describedby={preparation === null ? undefined : noteId}
            onClick={() => setReviewing(true)}
          >
            {t.review}
          </Button>
        )}
      </div>
      {isRelease && holdsData !== undefined && holdsData.items.length > 0 && (
        <section className="lot-status-transition-holds" aria-label={t.holds.pane}>
          <h3 className="lot-status-transition-subtitle">{t.holds.title}</h3>
          <div
            ref={fitHolds.ref}
            className="wide-table lot-status-transition-table"
            style={resizableHolds.style}
            {...rowPickHandlers}
          >
            <Table
              density="compact"
              caption={t.holds.title}
              columns={fitHolds.columns}
              rows={holdsData.items}
              getRowId={(item) => String(item.lotHoldId)}
              sort={null}
            />
          </div>
        </section>
      )}
      {preparation !== null && (
        <p id={noteId} className="lot-status-transition-preparation-note" role="status">
          {preparation}
        </p>
      )}
      {reviewOpen &&
        isCreate &&
        selectedTransition !== undefined &&
        lot.versionNo !== undefined &&
        Number.isSafeInteger(lot.versionNo) && (
          <CreateHoldExecution
            key={`${String(lot.lotId)}:${String(lot.versionNo)}:${selectedTransitionKey ?? ''}`}
            lotId={lot.lotId}
            lotNo={lot.lotNo}
            versionNo={lot.versionNo}
            maxHoldQty={lot.availableQty}
            warehouseId={lot.warehouseId}
            locationId={lot.locationId}
            targetLotStatusCode={selectedTransition.targetLotStatusCode}
            impact={selectedTransition.impact}
            statusLabel={targetLabel}
            onCreated={() => {
              refreshPreparation();
              setSelectedTransitionKey(null);
              setReviewing(false);
            }}
            onCancel={() => setReviewing(false)}
            onConfirmationChange={changeConfirmation}
            onStale={reloadExecutionOwner}
          />
        )}
      {reviewOpen &&
        isRelease &&
        selectedTransition !== undefined &&
        selectedHold !== undefined &&
        detailData !== undefined &&
        token !== undefined && (
          <ReleaseHoldExecution
            key={`${String(selectedHold.lotHoldId)}:${token}:${selectedTransitionKey ?? ''}`}
            etagPath={lotHoldDetailPath(selectedHold.lotHoldId)}
            lotHoldId={selectedHold.lotHoldId}
            lotNo={lot.lotNo}
            currentLotStatusCode={lot.lotStatusCode}
            holdReasonLabel={codeName(holdReasons.data?.items, selectedHold.reasonCode)}
            holdQtyText={holdQtyText(selectedHold)}
            maxReleaseQty={detailData.holdQty ?? lot.heldQty}
            warehouseId={lot.warehouseId}
            locationId={lot.locationId}
            targetLotStatusCode={selectedTransition.targetLotStatusCode}
            statusLabel={targetLabel}
            onReleased={() => {
              refreshPreparation();
              setSelectedHoldId(null);
              setReviewing(false);
            }}
            onCancel={() => setReviewing(false)}
            onConfirmationChange={changeConfirmation}
            onStale={reloadExecutionOwner}
          />
        )}
    </PreparationPane>
  );
};
