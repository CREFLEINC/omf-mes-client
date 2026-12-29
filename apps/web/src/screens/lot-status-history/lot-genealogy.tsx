import { AlertBanner, Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { PageNav } from '../../patterns/page-nav';
import { LOT_PAGE_SIZES, type LotPageSize } from './filters';
import { useCodeNames, WORK_ORDER_STATUS_GROUP } from '../../patterns/trace-tree/queries';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import { useFourMChangeTypeLabel } from '../four-m-inputs/panel';

type AffectedProductionLots = components['schemas']['AffectedProductionLots'];
type InputMaterials = components['schemas']['InputMaterials'];
type UsedSerials = components['schemas']['UsedSerials'];
type InputMaterial = InputMaterials['items'][number];
type UsedSerial = UsedSerials['items'][number];

const t = messages.lotGenealogy;
const trace = messages.traceTree;

export const isTraceNotFinalized = (
  data: { traceBlockedCode?: string | null } | undefined,
): boolean => data?.traceBlockedCode === 'NOT_FINALIZED';
const shared = messages.lotStatusHistory;
type AffectedLot = AffectedProductionLots['items'][number];
const SERIAL_PAGE = 50;

const OneLine = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export const lotGenealogyKeys = {
  inputs: (lotId: number) => ['lot-genealogy', 'inputs', lotId] as const,
  lots: (lotId: number) => ['lot-genealogy', 'lots', lotId] as const,
  serials: (lotId: number, page: number) => ['lot-genealogy', 'serials', lotId, page] as const,
};

export const ProductionLotInputs = ({
  lotId,
  compact = false,
}: {
  lotId: number;
  compact?: boolean;
}) => {
  const { client } = useApiClient();
  const changeTypeLabel = useFourMChangeTypeLabel();
  const workOrderStatus = useCodeNames(WORK_ORDER_STATUS_GROUP);
  const inputs = useQuery({
    queryKey: lotGenealogyKeys.inputs(lotId),
    queryFn: ({ signal }): Promise<InputMaterials> =>
      runRequest(() =>
        client.GET('/trace/lots/{lotId}/input-materials', { params: { path: { lotId } }, signal }),
      ),
  });
  const fourMText = (row: InputMaterial): string =>
    row.fourMChange === undefined
      ? t.empty
      : [
          row.fourMChange.changeTypeCode === undefined
            ? undefined
            : changeTypeLabel(row.fourMChange.changeTypeCode),
          row.fourMChange.remarks,
        ]
          .filter((part) => part !== undefined)
          .join(', ');
  const inputColumns: Column<InputMaterial>[] = [
    {
      key: 'workOrders',
      header: t.inputs.columns.workOrders,
      width: '152px',
      render: (row) => (
        <OneLine text={row.workOrders.map((workOrder) => workOrder.workOrderNo).join(', ')} />
      ),
    },
    {
      key: 'lot',
      header: t.inputs.columns.lot,
      width: '160px',
      render: (row) => <OneLine text={row.lotNo} />,
    },
    {
      key: 'item',
      header: t.inputs.columns.itemCode,
      width: '144px',
      render: (row) => <OneLine text={row.itemCode} />,
    },
    {
      key: 'itemName',
      header: t.inputs.columns.itemName,
      render: (row) => <OneLine text={row.itemName} />,
    },
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'fourM',
      header: t.inputs.columns.fourM,
      width: '160px',
      render: (row) => <OneLine text={fourMText(row)} />,
    },
  ];

  return (
    <section aria-label={t.inputs.heading} className="four-m-inputs">
      {compact ? (
        <div className="lot-status-pane-head">
          <h3>{t.inputs.heading}</h3>
          {inputs.data !== undefined && (
            <span className="field-note">
              {messages.lotStatusHistory.current.list.total(String(inputs.data.items.length))}
            </span>
          )}
        </div>
      ) : (
        <h3>{t.inputs.heading}</h3>
      )}
      {inputs.isPending ? (
        <p className="field-note">{t.inputs.loading}</p>
      ) : inputs.isError ? (
        <p className="field-error">{t.inputs.loadFailed}</p>
      ) : (
        <>
          {inputs.data.items.length === 0 ? (
            inputs.data.pendingWorkOrders.length === 0 && (
              <p className="field-note">{t.inputs.none}</p>
            )
          ) : (
            <ListTable
              label={t.inputs.heading}
              storageKey="omf-mes:lot-status-history:columns:inputs"
              scrollX={false}
              columns={inputColumns}
              rows={inputs.data.items}
              getRowId={(row) => String(row.lotId)}
            />
          )}
          {inputs.data.pendingWorkOrders.length > 0 && (
            <ul className="lot-genealogy-pending" aria-label={t.inputs.pendingWorkOrders}>
              {inputs.data.pendingWorkOrders.map((workOrder) => (
                <li key={workOrder.workOrderId}>
                  <Chip variant="status" size="sm" status="info">
                    {workOrderStatus(workOrder.statusCode)}
                  </Chip>
                  <span>{workOrder.workOrderNo}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
};

export const MaterialLotUsage = ({
  lotId,
  onOpenLot,
  showSourceLots = false,
}: {
  lotId: number;
  onOpenLot?: (lot: AffectedLot) => void;
  showSourceLots?: boolean;
}) => {
  const { client } = useApiClient();
  const [page, setPage] = useState(1);
  const [lotPage, setLotPage] = useState(1);
  const [lotPageSize, setLotPageSize] = useState<LotPageSize>(100);
  const lots = useQuery({
    queryKey: lotGenealogyKeys.lots(lotId),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/trace/lots/{lotId}/affected-production-lots', {
          params: { path: { lotId } },
          signal,
        }),
      ),
  });
  const serials = useQuery({
    queryKey: lotGenealogyKeys.serials(lotId, page),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }): Promise<UsedSerials> =>
      runRequest(() =>
        client.GET('/trace/lots/{lotId}/used-serials', {
          params: { path: { lotId }, query: { page, size: SERIAL_PAGE } },
          signal,
        }),
      ),
  });

  const lotColumns: Column<AffectedLot>[] = [
    {
      key: 'lotNo',
      header: t.usage.lotColumns.lotNo,
      render: (row) => <OneLine text={row.lotNo} />,
    },
    {
      key: 'workOrderNo',
      header: t.usage.lotColumns.workOrderNo,
      width: '160px',
      render: (row) => <OneLine text={row.workOrderNo} />,
    },
    ...(showSourceLots
      ? [
          {
            key: 'sourceLots',
            header: t.usage.lotColumns.sourceLots,
            width: '240px',
            render: (row: AffectedLot) => {
              const sources = (row.sourceLots as AffectedLot['sourceLots'] | undefined) ?? [];
              const text = sources.map((source) => source.lotNo).join(', ');
              return text === '' ? (
                shared.values.empty
              ) : (
                <CutHint className="cut-hint-text" text={text}>
                  {text}
                </CutHint>
              );
            },
          },
        ]
      : []),
  ];
  const serialColumns: Column<UsedSerial>[] = [
    {
      key: 'serialNo',
      header: t.usage.serialColumns.serialNo,
      render: (row) => <OneLine text={row.serialNo} />,
    },
    {
      key: 'lotNo',
      header: t.usage.serialColumns.lotNo,
      width: '160px',
      render: (row) => <OneLine text={row.lotNo} />,
    },
    {
      key: 'producedAt',
      header: t.usage.serialColumns.producedAt,
      align: 'center',
      width: '144px',
      render: (row) =>
        row.producedAt === undefined
          ? t.empty
          : (formatPlantDateTime(row.producedAt) ?? row.producedAt),
    },
  ];
  const shownLots = (lots.data?.items ?? []).slice(
    (lotPage - 1) * lotPageSize,
    lotPage * lotPageSize,
  );

  return (
    <section aria-label={t.usage.heading}>
      <div>
        {lots.isPending && (
          <div role="status" aria-label={t.usage.loading}>
            <SkeletonText lines={3} />
          </div>
        )}
        {lots.isError && (
          <AlertBanner
            className="lot-detail-failure-banner"
            variant="error"
            title={t.usage.loadFailed}
            action={
              <Button
                variant="outlined"
                size="sm"
                aria-label={shared.detail.retryLabel(t.usage.heading)}
                onClick={() => void lots.refetch()}
              >
                {shared.detail.retry}
              </Button>
            }
          />
        )}
        {lots.data !== undefined && (
          <>
            <ListTable
              label={t.usage.lotsCaption}
              storageKey="omf-mes:lot-status:columns:usage"
              fitContent
              columns={lotColumns}
              rows={shownLots}
              getRowId={(row) => String(row.lotId)}
              {...(onOpenLot === undefined ? {} : { pick: { currentId: null, onPick: onOpenLot } })}
              empty={<EmptyState size="sm" title={t.usage.none} />}
            />
            <PageNav
              sizes={LOT_PAGE_SIZES}
              controlSize="sm"
              buttonSize="md"
              meta={{ page: lotPage, size: lotPageSize, total: lots.data.items.length }}
              onChangePage={setLotPage}
              onChangeSize={(size) => {
                setLotPageSize(size);
                setLotPage(1);
              }}
            />
            {isTraceNotFinalized(serials.data) && (
              <p className="field-note lot-genealogy-not-finalized">
                <Chip variant="status" size="sm" status="warning">
                  {trace.tree.finalizeChips.notFinalized}
                </Chip>{' '}
                {trace.end.notFinalizedSerials}
              </p>
            )}
            {serials.isError ? (
              <p className="field-error">{t.usage.loadFailed}</p>
            ) : serials.data !== undefined && serials.data.items.length > 0 ? (
              <>
                <ListTable
                  label={t.usage.serialsCaption}
                  storageKey="omf-mes:lot-status-history:columns:serials"
                  scrollX={false}
                  columns={serialColumns}
                  rows={serials.data.items}
                  getRowId={(row) => String(row.serialNumberId)}
                />
                <div className="lot-genealogy-pager">
                  <span className="field-note">
                    {t.usage.serialRange(
                      (page - 1) * SERIAL_PAGE + 1,
                      (page - 1) * SERIAL_PAGE + serials.data.items.length,
                      serials.data.page.total,
                    )}
                  </span>
                  <Button
                    variant="outlined"
                    size="sm"
                    disabled={page === 1 || serials.isFetching}
                    onClick={() => setPage((current) => current - 1)}
                  >
                    {t.usage.prev}
                  </Button>
                  <Button
                    variant="outlined"
                    size="sm"
                    disabled={page * SERIAL_PAGE >= serials.data.page.total || serials.isFetching}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    {t.usage.next}
                  </Button>
                </div>
              </>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
};
