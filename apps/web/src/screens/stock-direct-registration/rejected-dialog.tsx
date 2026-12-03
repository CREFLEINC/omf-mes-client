import { AlertBanner, Button, Dialog, EmptyState, SkeletonText, useToast } from '@crefle/web-ui';
import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { usePlantsAndOaCodes } from '../../patterns/oa-access';
import { formatQty } from '../../patterns/package-qty';
import { PageNav, type PageSize } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { ErpListTable } from '../erp-item/erp-data-parts';
import { DetailDialog } from './detail-dialog';
import { useLookups, useRegistrations } from './queries';
import { RegisterDialog } from './register-dialog';
import { placeOf } from './screen';
import { isLotType, type Registration } from './types';
import './screen.css';

const t = messages.stockDirectRegistration;
const DEFAULT_SIZE: PageSize = 20;

const positiveInteger = (value: string | null): number | null => {
  if (value === null || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
};

/**
 * 현황 관리 「재고 작업」 › [반려 건 재상신](omf-all-around#400) — 처리 이력 목록을 화면에 두지 않기로 해(사용자 지시
 * 2026-12-03) 반려된 등록만 모아 보인다. 줄마다 없앤 탭의 반려 줄과 같은 [정보 조회](반려 사유) · [재상신]이 서고,
 * 재상신 창 · 공장은 탭이던 때와 같다(그 등록의 공장). 공장은 위 줄에서 고른 사업부의 공장으로 좁힌다.
 */
export const RejectedRegistrationsDialog = ({ onClose }: { onClose: () => void }) => {
  const masterPlant = useMasterDataPlant();
  const plantId = positiveInteger(masterPlant.plantId);
  const plantsLookup = usePlantsAndOaCodes();
  const lookups = useLookups(plantId);
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(DEFAULT_SIZE);
  const [viewing, setViewing] = useState<Registration | null>(null);
  const [editing, setEditing] = useState<Registration | null>(null);

  const list = useRegistrations(
    {
      ...(plantId === null ? {} : { plantId }),
      statusCode: 'REJECTED',
      ...(page === 1 ? {} : { page }),
      size,
    },
    !masterPlant.isChecking,
  );
  const reasonName = (row: Registration): string =>
    lookups.data?.reasonNames.get(row.reasonCode) ?? row.reasonCode;

  const columns: Column<Registration>[] = [
    { key: 'registrationNo', header: t.columns.registrationNo, width: '150px' },
    {
      key: 'lotType',
      header: t.columns.lotType,
      width: '110px',
      align: 'center',
      render: (row) => (isLotType(row.lotTypeCode) ? t.lotTypes[row.lotTypeCode] : row.lotTypeCode),
    },
    { key: 'itemCode', header: t.columns.itemCode, width: '130px' },
    { key: 'itemName', header: t.columns.itemName, width: '180px' },
    {
      key: 'quantity',
      header: t.columns.quantity,
      width: '90px',
      align: 'center',
      render: (row) => formatQty(row.quantity),
    },
    { key: 'uomCode', header: t.columns.uom, width: '70px', align: 'center' },
    { key: 'place', header: t.columns.place, width: '180px', render: placeOf },
    { key: 'reason', header: t.columns.reason, width: '130px', render: reasonName },
    {
      key: 'actions',
      header: t.columns.actions,
      width: '190px',
      align: 'center',
      render: (row) => (
        <div className="stock-direct-registration-row-actions">
          <Button size="sm" variant="outlined" onClick={() => setViewing(row)}>
            {t.actions.view}
          </Button>
          <Button size="sm" onClick={() => setEditing(row)}>
            {t.actions.resubmit}
          </Button>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: t.columns.createdAt,
      width: '140px',
      render: (row) => formatPlantDateTime(row.createdAt) ?? row.createdAt,
    },
  ];

  const rows = list.data?.items ?? [];

  return (
    <>
      <Dialog
        className="stock-direct-registration-rejected-dialog"
        open={editing === null && viewing === null}
        size="lg"
        onClose={onClose}
        closeOnBackdropClick={false}
        title={t.rejected.title}
        footer={
          <Button variant="outlined" onClick={onClose}>
            {t.actions.close}
          </Button>
        }
      >
        {list.isError ? (
          <AlertBanner variant="error">{t.loadError}</AlertBanner>
        ) : list.isPending ? (
          <div role="status" aria-label={t.rejected.listLabel}>
            <SkeletonText lines={4} />
          </div>
        ) : (
          <>
            <ErpListTable
              label={t.rejected.listLabel}
              storageKey="omf-mes:stock-direct-registration:rejected:columns:v1"
              className="erp-data-list-static stock-direct-registration-list"
              scrollX
              columns={columns}
              rows={rows}
              getRowId={(row) => String(row.stockDirectRegistrationId)}
              empty={
                <EmptyState
                  size="sm"
                  title={t.rejected.emptyTitle}
                  description={t.rejected.emptyDescription}
                />
              }
            />
            <PageNav
              buttonSize="md"
              meta={list.data.page}
              onChangePage={setPage}
              onChangeSize={(next) => {
                setSize(next as PageSize);
                setPage(1);
              }}
            />
          </>
        )}
      </Dialog>

      {viewing !== null && (
        <DetailDialog
          row={viewing}
          place={placeOf(viewing)}
          reasonName={reasonName(viewing)}
          onClose={() => setViewing(null)}
          /* 반려 건에는 결재 · 연결 단추가 서지 않는다 — 창만 닫는다. */
          onDecided={() => setViewing(null)}
          onLink={() => setViewing(null)}
        />
      )}

      {editing !== null && (
        <RegisterDialog
          mode={{ kind: 'edit', row: editing }}
          /* 재상신은 그 등록의 공장으로 — 탭이던 때와 같다(PR #1857 리뷰). */
          plantId={editing.plantId}
          plantName={
            plantsLookup.data?.plants.find((plant) => plant.plantId === editing.plantId)
              ?.plantName ?? '—'
          }
          onClose={() => setEditing(null)}
          onDone={() => {
            toast.show({ variant: 'success', description: t.toast.resubmitted });
            setEditing(null);
          }}
        />
      )}
    </>
  );
};
