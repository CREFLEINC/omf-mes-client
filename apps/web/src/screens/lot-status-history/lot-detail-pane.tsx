import { AlertBanner, Button, Chip, Dialog, SkeletonText, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { lookupDisplayLabelWithInactive, type LookupSource } from '../../patterns/lookup-display';
import type { FilterOption } from './lot-filter-bar';
import { LotHoldDocuments } from './lot-hold-documents';
import { LotTimeline } from './lot-timeline';
import { useFourMChangeTypeLabel } from '../four-m-inputs/panel';
import { MaterialLotUsage, ProductionLotInputs } from './lot-genealogy';
import { lotStatusTone, useLotTypeOptions } from './options';
import { useLotDetail, useWorkOrderNo } from './queries';
import type { ProductLotSplitView } from './types';
import { useItemNameSources } from './reference-options';
import { useUomCodeOf, withUom } from './uoms';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSpec } from '../../patterns/item-spec';
import { locationOptionLabel } from '../../patterns/location-label';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { splitCodeName } from '../../patterns/split-code-name';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { directionOfLotType, lotTraceHref, tracePathOf } from '../../patterns/trace-tree/href';
import { useCodeNames } from '../../patterns/trace-tree/queries';
import { WipAdjustDialog } from './wip-adjust-dialog';
import { WipHistory } from './wip-history';
import { WipQuantityBox } from './wip-quantity-box';
import { LotStatusChangeLine } from '../lot-status-transition/status-change-line';

const t = messages.lotStatusHistory;
const WORK_ORDER_PROGRESS_PATH = '/production/work-order-progress';
const genealogyText = messages.lotGenealogy;
type HistoryTab = 'usage' | 'timeline' | 'holds' | 'wipQty';
export const WIP_ADJUST_PERMISSION = 'W-03-01-WIP-ADJ';
const LOT_STATUS_CHANGE_PATH = '/quality/lot-status-transition';
const EMPTY = '—';

const COMPLETION_VARIANCE_REASON_GROUP = 'WORK_ORDER_COMPLETION_VARIANCE_REASON';
const PRODUCED_LOT_TYPES: readonly string[] = ['PRODUCTION', 'WIP'];

const CompletionVarianceReason = ({ code }: { code: string }) => {
  const reasonName = useCodeNames(COMPLETION_VARIANCE_REASON_GROUP);
  return <>{reasonName(code)}</>;
};

const formatDateTime = (value: string | null): string => {
  if (value === null) return EMPTY;
  return formatPlantDateTime(value) ?? value;
};

const labelOf = (options: readonly FilterOption[], value: string): string =>
  options.find((option) => option.value === value)?.label ?? t.values.unlisted(value);

interface LotDetailPaneProps {
  lotId: number;
  lotTypeOptions: readonly FilterOption[];
  statusOptions: readonly FilterOption[];
  inDialog?: boolean;
  workOrder?: { workOrderId: number; workOrderNo: string };
}

export const LotDetailPane = ({
  lotId,
  lotTypeOptions,
  statusOptions,
  inDialog = false,
  workOrder,
}: LotDetailPaneProps) => {
  const detail = useLotDetail(lotId);
  const navigate = useNavigate();
  const { session } = useSession();
  const traceHref =
    detail.data !== undefined &&
    toWebAccess(session?.permissions).allows(
      tracePathOf(directionOfLotType(detail.data.lotTypeCode)),
    )
      ? lotTraceHref({ lotId, lotTypeCode: detail.data.lotTypeCode })
      : null;
  const fourMTypeLabel = useFourMChangeTypeLabel();
  const wip = detail.data?.wip ?? null;
  const wipOperationWorkOrderNo = wip?.operation?.workOrderNo ?? null;
  const wipWorkOrderNo = useWorkOrderNo(
    wipOperationWorkOrderNo === null ? (wip?.operation?.workOrderId ?? null) : null,
  );
  const canAdjustWip =
    !inDialog &&
    (session?.permissions === undefined || session.permissions.includes(WIP_ADJUST_PERMISSION));
  const [adjustingWip, setAdjustingWip] = useState(false);
  const canChangeStatus =
    !inDialog && toWebAccess(session?.permissions).allows(LOT_STATUS_CHANGE_PATH);
  const uomCodeOf = useUomCodeOf();
  const [chosenTab, setHistoryTab] = useState<HistoryTab>('usage');
  const showUsage = !inDialog || detail.data?.lotTypeCode === 'MATERIAL';
  const historyTab: HistoryTab =
    !showUsage && chosenTab === 'usage'
      ? 'timeline'
      : chosenTab === 'wipQty' && wip === null
        ? showUsage
          ? 'usage'
          : 'timeline'
        : chosenTab;
  const [parentOpen, setParentOpen] = useState(false);
  const productSplit = detail.data?.productSplit ?? null;
  const childSplit = productSplit?.role === 'CHILD' ? productSplit : null;
  const [openedLot, setOpenedLot] = useState<{
    lotId: number;
    lotNo: string;
    workOrderId: number;
    workOrderNo: string;
  } | null>(null);
  const dialogWorkOrder =
    workOrder ??
    (inDialog && detail.data?.sourceTypeCode === 'WORK_ORDER'
      ? { workOrderId: detail.data.sourceId, workOrderNo: '' }
      : undefined);
  const workOrderHref =
    dialogWorkOrder !== undefined &&
    toWebAccess(session?.permissions).allows(WORK_ORDER_PROGRESS_PATH)
      ? `${WORK_ORDER_PROGRESS_PATH}?${new URLSearchParams({
          ...(dialogWorkOrder.workOrderNo === '' ? {} : { q: dialogWorkOrder.workOrderNo }),
          workOrderId: String(dialogWorkOrder.workOrderId),
        }).toString()}`
      : null;
  const itemId = detail.data?.itemId;
  const itemNames = useItemNameSources(itemId === undefined ? [] : [itemId]);
  const itemSource: LookupSource = (itemId === undefined ? undefined : itemNames.get(itemId)) ?? {
    entries: [],
    isError: false,
    isLoading: true,
  };
  const itemParts = splitCodeName(lookupDisplayLabelWithInactive(itemSource, itemId), EMPTY);
  const retry = (
    <Button
      variant="outlined"
      size="sm"
      aria-label={t.detail.retryLabel(t.detail.title)}
      onClick={() => void detail.refetch()}
    >
      {t.detail.retry}
    </Button>
  );

  const actions = (
    <>
      {traceHref !== null && (
        <Button variant="outlined" size="md" onClick={() => void navigate(traceHref)}>
          {t.detail.trace}
        </Button>
      )}
      {workOrderHref !== null && (
        <Button variant="outlined" size="md" onClick={() => void navigate(workOrderHref)}>
          {genealogyText.usage.workOrderHistory}
        </Button>
      )}
    </>
  );

  return (
    <>
      <div className="lot-status-pane-head lot-status-detail-head">
        {inDialog ? (
          <h2 className="pane-title lot-dialog-title">{genealogyText.usage.dialogTitle}</h2>
        ) : (
          <h2 className="pane-title" id="lot-status-detail-title">
            {t.detail.title}
          </h2>
        )}
        {actions}
      </div>
      {detail.isPending && (
        <div role="status" aria-label={t.detail.loading}>
          <SkeletonText lines={3} />
        </div>
      )}
      {detail.isError && (
        <AlertBanner
          className="lot-detail-failure-banner"
          variant="error"
          title={t.detail.failed}
          action={retry}
        />
      )}
      {detail.data !== undefined && (
        <DetailHead
          label={t.detail.attributes}
          cells={(
            [
              [
                'wide',
                t.detail.fields.lotNo,
                <span className="lot-no-with-type">
                  <Chip variant="status" status="info" size="sm">
                    {labelOf(lotTypeOptions, detail.data.lotTypeCode)}
                  </Chip>
                  {detail.data.lotNo}
                  {detail.data.split !== null && (
                    <Chip variant="status" status="idle" size="sm">
                      {t.detail.split.chip}
                    </Chip>
                  )}
                  {productSplit != null && productSplit.confirmedAt === null && (
                    <Chip variant="status" status="warning" size="sm">
                      {t.detail.productSplit.unconfirmedChip}
                    </Chip>
                  )}
                </span>,
              ],
              ['short', t.detail.fields.itemCode, itemParts.code],
              ['wide', t.detail.fields.itemName, itemParts.name],
              ['wide', messages.common.itemSpec, <ItemSpec of={{ itemId: detail.data.itemId }} />],
              [
                'short',
                t.detail.fields.status,
                <Chip variant="status" status={lotStatusTone(detail.data.statusCode)} size="sm">
                  {labelOf(statusOptions, detail.data.statusCode)}
                </Chip>,
              ],
              [
                'short',
                t.detail.fields.initialQty,
                withUom(String(detail.data.initialQty), uomCodeOf(detail.data.uomId)),
              ],
              ['short', t.detail.fields.expiryDate, detail.data.expiryDate ?? EMPTY],
              ['short', t.detail.fields.manufacturedAt, formatDateTime(detail.data.manufacturedAt)],
              ...(PRODUCED_LOT_TYPES.includes(detail.data.lotTypeCode)
                ? ([
                    ['short', t.detail.fields.completedAt, formatDateTime(detail.data.completedAt)],
                    [
                      'short',
                      t.detail.fields.completionVarianceReason,
                      detail.data.completionVarianceReasonCode === null ? (
                        EMPTY
                      ) : (
                        <CompletionVarianceReason code={detail.data.completionVarianceReasonCode} />
                      ),
                    ],
                  ] as const)
                : []),
              [
                'short',
                t.detail.fields.fourMChange,
                detail.data.fourMChange === null
                  ? EMPTY
                  : [
                      fourMTypeLabel(detail.data.fourMChange.changeTypeCode ?? ''),
                      detail.data.fourMChange.remarks,
                    ]
                      .filter((part) => part !== undefined && part !== null && part !== '')
                      .join(' · ') || EMPTY,
              ],
              ...(wip === null
                ? []
                : ([
                    [
                      'wide',
                      t.detail.wip.operation,
                      wip.operation === null
                        ? EMPTY
                        : t.detail.wip.operationText(
                            wip.operation.operationSeq,
                            wip.operation.processCode,
                            wip.operation.processName,
                            wipOperationWorkOrderNo ?? wipWorkOrderNo.data ?? null,
                          ),
                    ],
                    ...(wip.quantities !== null
                      ? []
                      : ([
                          [
                            'wide',
                            t.detail.wip.remaining,
                            wip.remainingQty === null || wip.producedQty === null
                              ? EMPTY
                              : t.detail.wip.remainingText(
                                  withUom(String(wip.remainingQty), uomCodeOf(detail.data.uomId)),
                                  String(wip.producedQty),
                                  String(Number((wip.producedQty - wip.remainingQty).toFixed(6))),
                                ),
                          ],
                        ] as const)),
                  ] as const)),
            ] as const
          ).map(([size, label, value]): DetailHeadCell => ({
            key: label,
            label,
            value,
            ...(size === 'wide' ? { size: 'wide' as const } : {}),
            ...(label === t.detail.fields.itemCode ? { code: true } : {}),
          }))}
        />
      )}

      {detail.data !== undefined && canChangeStatus && (
        <LotStatusChangeLine lotId={lotId} lotNo={detail.data.lotNo} />
      )}
      {detail.data !== undefined &&
        wip !== null &&
        wip.quantities !== null &&
        wip.producedQty !== null &&
        wip.remainingQty !== null && (
          <WipQuantityBox
            quantities={wip.quantities}
            producedQty={wip.producedQty}
            remainingQty={wip.remainingQty}
            producedOn={wip.producedOn}
            uomCode={uomCodeOf(detail.data.uomId)}
            canAdjust={canAdjustWip}
            onAdjust={() => setAdjustingWip(true)}
          />
        )}
      {detail.data?.split != null && (
        <section className="lot-detail-split" aria-label={t.detail.split.label}>
          <DetailHead
            label={t.detail.split.label}
            cells={[
              {
                key: 'parent',
                label: (
                  <span className="info-label">
                    {t.detail.split.parent}
                    <InfoTip
                      text={childSplit === null ? t.detail.split.note : t.detail.productSplit.note}
                    />
                  </span>
                ),
                size: 'wide',
                value: (
                  <>
                    <Button
                      variant="text"
                      size="sm"
                      title={t.detail.split.parentView}
                      onClick={() => setParentOpen(true)}
                    >
                      {detail.data.split.parentLotNo}
                    </Button>
                    {/-S\d+$/u.test(detail.data.split.parentLotNo) && (
                      <Chip variant="status" status="idle" size="sm">
                        {t.detail.split.parentAlsoSplit}
                      </Chip>
                    )}
                  </>
                ),
              },
              ...(childSplit === null
                ? [
                    {
                      key: 'qty',
                      label: t.detail.split.qty,
                      value: withUom(String(detail.data.initialQty), uomCodeOf(detail.data.uomId)),
                    },
                    {
                      key: 'at',
                      label: t.detail.split.at,
                      value: formatDateTime(detail.data.split.splitAt),
                    },
                  ]
                : productSplitCells(childSplit, uomCodeOf(detail.data.uomId), formatDateTime)),
              ...(detail.data.split.goodsIssue === null
                ? []
                : [
                    {
                      key: 'issue',
                      label: t.detail.split.issue,
                      value: t.detail.split.issueText(
                        detail.data.split.goodsIssue.goodsIssueNo,
                        detail.data.split.goodsIssue.lineNo,
                      ),
                    },
                  ]),
            ]}
          />
        </section>
      )}
      {detail.data?.sourceTypeCode === 'WORK_ORDER' && (
        <ProductionLotInputs lotId={lotId} compact={inDialog} />
      )}
      <Tabs
        aria-label={t.detail.historyTabs}
        value={historyTab}
        onChange={(value) => setHistoryTab(value as HistoryTab)}
        items={[
          ...(showUsage
            ? [
                {
                  value: 'usage',
                  label: genealogyText.usage.heading,
                  content:
                    historyTab === 'usage' ? (
                      <MaterialLotUsage
                        lotId={lotId}
                        showSourceLots={(detail.data?.splitChildCount ?? 0) > 0}
                        {...(inDialog ? {} : { onOpenLot: setOpenedLot })}
                      />
                    ) : null,
                },
              ]
            : []),
          {
            value: 'timeline',
            label: t.timeline.pane,
            content:
              historyTab === 'timeline' ? (
                <LotTimeline lotId={lotId} statusOptions={statusOptions} embedded />
              ) : null,
          },
          {
            value: 'holds',
            label: t.holdDocuments.pane,
            content: historyTab === 'holds' ? <LotHoldDocuments key={lotId} lotId={lotId} /> : null,
          },
          ...(wip === null
            ? []
            : [
                {
                  value: 'wipQty',
                  label: t.detail.wipHistory.tab,
                  content:
                    historyTab === 'wipQty' ? (
                      <WipHistory
                        key={lotId}
                        lotId={lotId}
                        uomCode={uomCodeOf(detail.data?.uomId ?? null)}
                      />
                    ) : null,
                },
              ]),
        ]}
      />
      {adjustingWip &&
        detail.data !== undefined &&
        wip?.quantities != null &&
        wip.remainingQty !== null && (
          <WipAdjustDialog
            lotId={lotId}
            lotNo={detail.data.lotNo}
            remainingQty={wip.remainingQty}
            adjustedQty={wip.quantities.adjustedQty}
            uomCode={uomCodeOf(detail.data.uomId)}
            onClose={() => {
              setAdjustingWip(false);
              setHistoryTab('wipQty');
            }}
          />
        )}
      {parentOpen && detail.data?.split != null && (
        <LotHistoryDialog
          lot={{ lotId: detail.data.split.parentLotId, lotNo: detail.data.split.parentLotNo }}
          lotTypeOptions={lotTypeOptions}
          statusOptions={statusOptions}
          onClose={() => setParentOpen(false)}
        />
      )}
      {openedLot !== null && (
        <LotHistoryDialog
          lot={openedLot}
          lotTypeOptions={lotTypeOptions}
          statusOptions={statusOptions}
          onClose={() => setOpenedLot(null)}
        />
      )}
    </>
  );
};

interface LotHistoryDialogProps {
  lot: { lotId: number; lotNo: string; workOrderId?: number; workOrderNo?: string };
  lotTypeOptions?: readonly FilterOption[];
  statusOptions: readonly FilterOption[];
  onClose: () => void;
}

export const LotHistoryDialog = ({
  lot,
  lotTypeOptions,
  statusOptions,
  onClose,
}: LotHistoryDialogProps) => {
  const lotTypes = useLotTypeOptions();
  const typeOptions =
    lotTypeOptions ??
    (lotTypes.data?.items ?? []).map((item) => ({ value: item.code, label: item.label }));
  return (
    <Dialog
      open
      size="lg"
      aria-label={genealogyText.usage.dialogTitle}
      onClose={onClose}
      showCloseButton={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
    >
      <div className="lot-status-detail-dialog lot-usage-detail-dialog">
        <LotDetailPane
          key={lot.lotId}
          lotId={lot.lotId}
          lotTypeOptions={typeOptions}
          statusOptions={statusOptions}
          inDialog
          {...(lot.workOrderId === undefined
            ? {}
            : { workOrder: { workOrderId: lot.workOrderId, workOrderNo: lot.workOrderNo ?? '' } })}
        />
      </div>
    </Dialog>
  );
};

const productSplitCells = (
  split: ProductLotSplitView,
  uomCode: string | null,
  formatDateTime: (value: string | null) => string,
): DetailHeadCell[] => {
  const ps = t.detail.productSplit;
  return [
    { key: 'qty', label: ps.qty, value: withUom(String(split.splitQty), uomCode) },
    {
      key: 'at',
      label: ps.at,
      size: 'wide',
      value: ps.atText(formatDateTime(split.splitAt), split.splitTerminalCode, split.splitWorkerNo),
    },
    {
      key: 'location',
      label: ps.location,
      value: ps.locationText(
        split.location.warehouseCode,
        locationOptionLabel({
          locationCode: split.location.locationCode,
          aliasName: split.location.locationAliasName,
        }),
      ),
    },
    {
      key: 'confirmed',
      label: ps.confirmed,
      size: 'wide',
      value:
        split.confirmedAt === null
          ? ps.notConfirmed
          : ps.confirmedText(formatDateTime(split.confirmedAt), split.confirmedWorkerNo),
    },
    {
      key: 'workOrder',
      label: ps.workOrder,
      value: split.workOrderNo === null ? EMPTY : ps.workOrderText(split.workOrderNo),
    },
  ];
};
