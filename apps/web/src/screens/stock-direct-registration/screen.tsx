import {
  AlertBanner,
  Breadcrumb,
  Button,
  Chip,
  Dialog,
  EmptyState,
  SkeletonText,
  useToast,
  type ChipStatus,
  type Column,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { ManagedTable } from '../../patterns/managed-table';
import { SaveErrorBanner } from '../../patterns/master';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { usePlantsAndOaCodes } from '../../patterns/oa-access';
import { formatQty } from '../../patterns/package-qty';
import { PageNav, PAGE_SIZES, type PageSize } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { ScreenHeader } from '../../patterns/screen-header';
import { Select } from '../../patterns/select';
import { serverReasonOf } from '../../patterns/server-reason';
import { toPostBody } from './form';
import {
  useDetailFetcher,
  useLookups,
  usePostRegistration,
  useRegistrations,
  type ListQuery,
} from './queries';
import { RegisterDialog, type DialogMode } from './register-dialog';
import { LOT_TYPES, isLotType, rowStatusOf, type Registration, type RowStatus } from './types';

const t = messages.stockDirectRegistration;
const DEFAULT_SIZE: PageSize = 50;

const STATUS_TONE: Record<RowStatus, ChipStatus> = {
  PENDING: 'info',
  APPROVED: 'success',
  REJECTED: 'error',
  POSTED: 'idle',
};

const positiveInteger = (value: string | null): number | null => {
  if (value === null || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
};

/** 창고/위치 또는 반제품의 투입할 공정. */
export const placeOf = (row: Registration): string => {
  if (row.lotTypeCode === 'WIP') return row.targetProcessName ?? '—';
  const parts = [row.warehouseName, row.locationCode].filter(
    (part): part is string => part !== null && part !== undefined && part !== '',
  );
  return parts.length === 0 ? '—' : parts.join(' / ');
};

/**
 * 반영 거부 — 결재가 끝나지 않았거나(APPROVAL_IN_PROGRESS · APPROVAL_REQUIRED) 하는 확정 사유는 서버 문구 그대로,
 * 경합(VERSION_CONFLICT)과 그 밖은 공용 배너가 말한다.
 */
const PostErrorBanner = ({ error }: { error: ApiError | null }) => {
  const reason =
    error !== null && error.kind === 'conflict' && error.code !== 'VERSION_CONFLICT'
      ? serverReasonOf(error)
      : null;
  return reason === null ? (
    <SaveErrorBanner error={error} />
  ) : (
    <div className="banner-slot">
      <AlertBanner variant="error">{reason}</AlertBanner>
    </div>
  );
};

export const StockDirectRegistrationScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = positiveInteger(searchParams.get('page')) ?? 1;
  const size =
    PAGE_SIZES.find((value) => String(value) === searchParams.get('size')) ?? DEFAULT_SIZE;
  const typeParam = searchParams.get('type');
  const lotTypeCode = isLotType(typeParam) ? typeParam : null;
  const filterId = useId();

  const masterPlant = useMasterDataPlant();
  const plantId = positiveInteger(masterPlant.plantId);
  const plantsLookup = usePlantsAndOaCodes();
  const plantName =
    plantsLookup.data?.plants.find((plant) => plant.plantId === plantId)?.plantName ?? '—';

  const query = useMemo<ListQuery>(
    () => ({
      ...(plantId === null ? {} : { plantId }),
      ...(lotTypeCode === null ? {} : { lotTypeCode }),
      ...(page === 1 ? {} : { page }),
      size,
    }),
    [lotTypeCode, page, plantId, size],
  );
  const list = useRegistrations(query, !masterPlant.isChecking);
  const lookups = useLookups(plantId);
  const toast = useToast();

  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [postTarget, setPostTarget] = useState<Registration | null>(null);
  const [postDetailError, setPostDetailError] = useState(false);
  const fetchDetail = useDetailFetcher();
  const post = usePostRegistration(postTarget?.stockDirectRegistrationId ?? null, (data) => {
    setPostTarget(null);
    toast.show({ variant: 'success', description: t.toast.posted(data.lotNo ?? '—') });
  });

  const setFilters = (next: { type?: string | null; page?: number; size?: number }): void => {
    const params = new URLSearchParams();
    const type = next.type === undefined ? lotTypeCode : next.type;
    const nextPage = next.page ?? 1;
    const nextSize = next.size ?? size;
    if (type !== null && type !== '') params.set('type', type);
    if (nextPage > 1) params.set('page', String(nextPage));
    if (nextSize !== DEFAULT_SIZE) params.set('size', String(nextSize));
    setSearchParams(params);
  };

  const confirmPost = async (): Promise<void> => {
    if (postTarget === null) return;
    setPostDetailError(false);
    try {
      /* 잠금 토큰(ETag)을 상세 경로에 새로 받는다 — 반영의 If-Match 가 그 값이다. */
      await fetchDetail(postTarget.stockDirectRegistrationId);
    } catch {
      setPostDetailError(true);
      return;
    }
    post.write(toPostBody());
  };

  const columns: Column<Registration>[] = [
    { key: 'registrationNo', header: t.columns.registrationNo, width: '150px' },
    {
      key: 'lotType',
      header: t.columns.lotType,
      width: '110px',
      render: (row) => (isLotType(row.lotTypeCode) ? t.lotTypes[row.lotTypeCode] : row.lotTypeCode),
    },
    { key: 'itemCode', header: t.columns.itemCode, width: '130px' },
    { key: 'itemName', header: t.columns.itemName, width: '180px' },
    {
      key: 'quantity',
      header: t.columns.quantity,
      width: '90px',
      align: 'end',
      render: (row) => formatQty(row.quantity),
    },
    { key: 'uomCode', header: t.columns.uom, width: '70px' },
    { key: 'place', header: t.columns.place, width: '180px', render: placeOf },
    {
      key: 'reason',
      header: t.columns.reason,
      width: '130px',
      render: (row) => lookups.data?.reasonNames.get(row.reasonCode) ?? row.reasonCode,
    },
    {
      key: 'status',
      header: t.columns.status,
      width: '130px',
      render: (row) => {
        const status = rowStatusOf(row);
        return status === null ? (
          '—'
        ) : (
          <Chip variant="status" size="sm" status={STATUS_TONE[status]}>
            {t.status[status]}
          </Chip>
        );
      },
    },
    { key: 'lotNo', header: t.columns.lotNo, width: '170px', render: (row) => row.lotNo ?? '—' },
    {
      key: 'createdBy',
      header: t.columns.createdBy,
      width: '100px',
      render: (row) => row.createdByName ?? '—',
    },
    {
      key: 'createdAt',
      header: t.columns.createdAt,
      width: '140px',
      render: (row) => formatPlantDateTime(row.createdAt) ?? row.createdAt,
    },
    {
      key: 'actions',
      header: t.columns.actions,
      width: '150px',
      render: (row) => {
        const status = rowStatusOf(row);
        if (status === 'APPROVED') {
          return (
            <Button
              size="sm"
              onClick={() => {
                post.reset();
                setPostDetailError(false);
                setPostTarget(row);
              }}
            >
              {t.actions.post}
            </Button>
          );
        }
        if (status === 'REJECTED') {
          return (
            <Button size="sm" variant="outlined" onClick={() => setDialog({ kind: 'edit', row })}>
              {t.actions.resubmit}
            </Button>
          );
        }
        return null;
      },
    },
  ];

  const rows = list.data?.items ?? [];
  const meta = list.data?.page ?? { page, size, total: 0 };
  const empty = <EmptyState size="sm" title={t.empty.title} description={t.empty.description} />;

  return (
    <>
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
        actions={
          <Button onClick={() => setDialog({ kind: 'create' })}>{t.actions.register}</Button>
        }
      />
      <div className="list-detail-workspace">
        <section className="pane po-board-filter list-detail-filter" aria-label={t.panes.filter}>
          <div className="field-cell">
            <label className="field-label" htmlFor={filterId}>
              {t.filters.lotType}
            </label>
            <Select
              id={filterId}
              value={lotTypeCode ?? ''}
              options={[
                { value: '', label: t.filters.allLotTypes },
                ...LOT_TYPES.map((code) => ({ value: code, label: t.lotTypes[code] })),
              ]}
              onChange={(value) => setFilters({ type: value })}
            />
          </div>
        </section>
        <div className="po-board-split list-detail-split erp-data-list-only-split">
          <section className="pane list-detail-list" aria-label={t.panes.list}>
            <div className="po-board-list-head">
              <h2 className="pane-title">{t.panes.list}</h2>
              {list.data !== undefined && (
                <span className="po-board-list-count">
                  {messages.common.paneList.count(list.data.page.total)}
                </span>
              )}
            </div>
            {list.isError ? (
              <AlertBanner variant="error">{t.loadError}</AlertBanner>
            ) : list.isPending ? (
              <div role="status" aria-label={t.panes.list}>
                <SkeletonText lines={4} />
              </div>
            ) : rows.length === 0 ? (
              empty
            ) : (
              <ManagedTable
                storageKey="omf-mes:stock-direct-registration:columns"
                columns={columns}
                rows={rows}
                getRowId={(row) => String(row.stockDirectRegistrationId)}
                caption={<span className="visually-hidden">{t.panes.list}</span>}
                scrollX
                empty={empty}
              />
            )}
            {!list.isPending && !list.isError && (
              <PageNav
                buttonSize="md"
                meta={meta}
                onChangePage={(nextPage) => setFilters({ page: nextPage })}
                onChangeSize={(nextSize) => setFilters({ size: nextSize })}
              />
            )}
          </section>
        </div>
      </div>

      {dialog !== null && (
        <RegisterDialog
          mode={dialog}
          plantId={plantId}
          plantName={plantName}
          onClose={() => setDialog(null)}
          onDone={() => {
            toast.show({
              variant: 'success',
              description: dialog.kind === 'create' ? t.toast.created : t.toast.resubmitted,
            });
            setDialog(null);
          }}
        />
      )}

      {postTarget !== null && (
        <Dialog
          className="dialog-icon-check"
          open
          size="sm"
          title={t.dialog.postTitle}
          closeOnBackdropClick={false}
          showCloseButton={false}
          onClose={() => {
            if (!post.isSaving) setPostTarget(null);
          }}
          footer={
            <>
              <Button
                variant="outlined"
                disabled={post.isSaving}
                onClick={() => setPostTarget(null)}
              >
                {t.actions.cancel}
              </Button>
              <Button
                loading={post.isSaving}
                disabled={post.isSaving}
                onClick={() => {
                  void confirmPost();
                }}
              >
                {t.actions.post}
              </Button>
            </>
          }
        >
          {postDetailError && <AlertBanner variant="error">{t.detailLoadError}</AlertBanner>}
          <PostErrorBanner error={post.error} />
          <p>{t.dialog.postBody(postTarget.registrationNo)}</p>
        </Dialog>
      )}
    </>
  );
};
