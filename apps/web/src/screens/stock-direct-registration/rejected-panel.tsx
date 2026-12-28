import { AlertBanner, Button, EmptyState, SkeletonText, useToast } from '@crefle/web-ui';
import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { usePlantsAndOaCodes } from '../../patterns/oa-access';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { PageNav, type PageSize } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { DetailDialog } from './detail-dialog';
import { useLookups, useRegistrations } from './queries';
import { RegisterDialog } from './register-dialog';
import { oneLine, placeOf } from './screen';
import { isLotType, type Registration } from './types';
import './screen.css';

const t = messages.stockDirectRegistration;
const DEFAULT_SIZE: PageSize = 100;

const positiveInteger = (value: string | null): number | null => {
  if (value === null || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
};

export const RejectedRegistrationsPanel = () => {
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
    { key: 'registrationNo', header: t.columns.registrationNo, width: '150px', align: 'center' },
    {
      key: 'lotType',
      header: t.columns.lotType,
      width: '110px',
      align: 'center',
      render: (row) => (isLotType(row.lotTypeCode) ? t.lotTypes[row.lotTypeCode] : row.lotTypeCode),
    },
    { key: 'itemCode', header: t.columns.itemCode, width: '130px' },
    {
      key: 'itemName',
      header: t.columns.itemName,
      width: '180px',
      render: (row) => oneLine(row.itemName),
    },
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'quantity',
      header: t.columns.quantity,
      width: '90px',
      align: 'center',
      render: (row) => formatQty(row.quantity),
    },
    { key: 'uomCode', header: t.columns.uom, width: '70px', align: 'center' },
    {
      key: 'place',
      header: t.columns.place,
      width: '180px',
      align: 'center',
      render: (row) => oneLine(placeOf(row)),
    },
    {
      key: 'reason',
      header: t.columns.reason,
      width: '130px',
      render: (row) => oneLine(reasonName(row)),
    },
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
      align: 'center',
      header: t.columns.createdAt,
      width: '140px',
      render: (row) => formatPlantDateTime(row.createdAt) ?? row.createdAt,
    },
  ];

  const rows = list.data?.items ?? [];

  return (
    <>
      {list.isError ? (
        <AlertBanner variant="error">{t.loadError}</AlertBanner>
      ) : list.isPending ? (
        <div role="status" aria-label={t.rejected.listLabel}>
          <SkeletonText lines={4} />
        </div>
      ) : (
        <>
          <ListTable
            label={t.rejected.listLabel}
            storageKey="omf-mes:stock-direct-registration:rejected:columns:v1"
            fitContent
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

      {viewing !== null && (
        <DetailDialog
          row={viewing}
          place={placeOf(viewing)}
          reasonName={reasonName(viewing)}
          onClose={() => setViewing(null)}
          onDecided={() => setViewing(null)}
          onLink={() => setViewing(null)}
        />
      )}

      {editing !== null && (
        <RegisterDialog
          mode={{ kind: 'edit', row: editing }}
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
