import { messages } from '@omf-mes/i18n';
import './equipment-occupancy.css';
import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  Dialog,
  Icon,
  SkeletonText,
  TextField,
} from '@crefle/web-ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CutHint } from '../../../patterns/cut-hint';
import { ItemSpecEntry } from '../../../patterns/item-spec';
import { formatPlantDateTime } from '../../../patterns/plant-time';
import { ListEmpty } from '../../../patterns/list-empty';
import { ListTable } from '../../../patterns/list-table';
import { PageNav } from '../../../patterns/page-nav';
import { pageSizesWith } from '../../../patterns/page-nav/page-size-param';
import {
  REFERENCE_PAGE_SIZE,
  type ReferenceRow,
  type ReferenceSource,
} from '../../../patterns/reference-picker';
import { useProductionPlanDetail } from '../../production-plan/queries';
import { useProductionOrderCodeNames } from '../code-names';
import { useItemCodeNames } from '../item-lookups';
import { useUomReferenceLookup } from '../reference-lookups';
import {
  allocationOverlap,
  allocationClearLabel,
  allocationStatus,
  validAllocationWindow,
  type EquipmentAllocation,
} from './equipment-occupancy-model';
import { useEquipmentOccupancy } from './equipment-occupancy-query';

const w = messages.erpWoAssign;
const o = w.occupancy;
const p = w.picker;
const time = (value: string | null | undefined) => formatPlantDateTime(value) ?? o.unregistered;
const Time = ({ value }: { value?: string | null }) => (
  <span className="erp-equipment-occupancy-time">{time(value)}</span>
);
const PlanNumber = ({ id }: { id: number }) => {
  const plan = useProductionPlanDetail(id);
  return <>{plan.data?.planNo ?? (plan.isError ? w.common.loadFailed : w.common.loading)}</>;
};
const AllocationDetail = ({ row }: { row: EquipmentAllocation }) => {
  const items = useItemCodeNames([row.itemId]);
  const units = useUomReferenceLookup();
  const itemName = items.get(row.itemId)?.itemName ?? w.common.loading;
  return (
    <section className="erp-equipment-occupancy-detail" aria-label={o.detailLabel}>
      <dl>
        <div>
          <dt>{o.workOrderNo}</dt>
          <dd>{row.workOrderNo}</dd>
        </div>
        <div>
          <dt>{o.itemCode}</dt>
          <dd>{row.itemCode ?? '—'}</dd>
        </div>
        <div className="wide">
          <dt>{o.itemName}</dt>
          <dd>{itemName}</dd>
        </div>
        <ItemSpecEntry of={{ itemId: row.itemId }} className="wide" />
        <div>
          <dt>{o.operation}</dt>
          <dd>{row.routingOperationName ?? row.processName ?? '—'}</dd>
        </div>
        <div>
          <dt>{o.qty}</dt>
          <dd>
            {row.orderQty.toLocaleString('ko-KR')}{' '}
            {units.entries.find((entry) => entry.value === String(row.uomId))?.label ?? ''}
          </dd>
        </div>
      </dl>
    </section>
  );
};

const ph = messages.erpWorkOrderFlow.process.placeholders;

export const EquipmentOccupancy = ({
  equipmentId,
  selfId,
  start,
  end,
  label,
}: {
  equipmentId: number | null;
  selfId: number;
  start: string;
  end: string;
  label: string;
}) => {
  const query = useEquipmentOccupancy(equipmentId, selfId);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [cleared, setCleared] = useState(false);
  const codeNames = useProductionOrderCodeNames();
  if (equipmentId === null) return null;
  const allRows = query.data ?? [];
  const rows = allRows.filter((row) => {
    if (
      !validAllocationWindow(start, end) ||
      !validAllocationWindow(row.plannedStartAt ?? '', row.plannedEndAt ?? '')
    )
      return true;
    const from = formatPlantDateTime(row.plannedStartAt)?.slice(0, 10) ?? '';
    const to = formatPlantDateTime(row.plannedEndAt)?.slice(0, 10) ?? '';
    return from <= end.slice(0, 10) && to >= start.slice(0, 10);
  });
  const selected = cleared
    ? undefined
    : (rows.find((row) => row.workOrderId === selectedId) ??
      rows.find((row) => allocationOverlap(row, start, end)) ??
      rows[0]);
  const columns: Column<EquipmentAllocation>[] = [
    {
      key: 'erp',
      header: 'ERP W/O',
      width: '150px',
      align: 'center',
      render: (row) => row.productionOrderNo ?? '—',
    },
    {
      key: 'plan',
      header: o.columns.planNo,
      width: '165px',
      align: 'center',
      render: (row) => <PlanNumber id={row.productionPlanId} />,
    },
    {
      key: 'start',
      header: o.columns.start,
      align: 'center',
      width: '150px',
      render: (row) => <Time value={row.plannedStartAt} />,
    },
    {
      key: 'end',
      header: o.columns.end,
      align: 'center',
      width: '150px',
      render: (row) => <Time value={row.plannedEndAt} />,
    },
    {
      key: 'status',
      header: o.columns.status,
      width: '95px',
      align: 'center',
      render: (row) => <Chip size="sm">{codeNames.workOrderStatus(row.statusCode)}</Chip>,
    },
    {
      key: 'overlap',
      header: o.columns.overlap,
      align: 'center',
      width: '190px',
      render: (row) => {
        if (!validAllocationWindow(row.plannedStartAt ?? '', row.plannedEndAt ?? ''))
          return o.checkAllocationTime;
        if (!validAllocationWindow(start, end)) return o.checkPlanTime;
        const overlap = allocationOverlap(row, start, end);
        if (!overlap) return '—';
        const text = o.overlapDuration(
          time(overlap.start),
          time(overlap.end),
          Math.floor(overlap.minutes / 60),
          overlap.minutes % 60,
        );
        return (
          <CutHint className="cut-hint-text" text={text}>
            <span className="erp-equipment-conflict">{text}</span>
          </CutHint>
        );
      },
    },
  ];
  return (
    <section className="erp-equipment-occupancy" aria-label={o.heading}>
      <div className="erp-equipment-occupancy-heading">
        <h3>{o.heading}</h3>
        <p>{label}</p>
        <Chip
          size="sm"
          variant="status"
          status={
            query.isError
              ? 'error'
              : query.isFetching
                ? 'idle'
                : allocationStatus(rows, start, end) === allocationClearLabel()
                  ? 'success'
                  : 'warning'
          }
        >
          {query.isError
            ? w.common.loadFailed
            : query.isFetching
              ? w.common.loading
              : allocationStatus(rows, start, end)}
        </Chip>
      </div>
      {query.isError ? (
        <AlertBanner
          variant="error"
          title={o.loadFailed}
          action={
            <Button size="sm" variant="outlined" onClick={() => void query.refetch()}>
              {w.common.retry}
            </Button>
          }
        />
      ) : query.isPending ? (
        <SkeletonText lines={3} />
      ) : (
        <>
          <ListTable
            label={o.heading}
            storageKey="omf-mes:equipment-occupancy:columns"
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.workOrderId)}
            pick={{
              currentId: selected ? String(selected.workOrderId) : null,
              label: (row) => o.rowDetail(row.productionOrderNo ?? '', row.workOrderNo),
              onPick: (row) => {
                setCleared(row.workOrderId === selected?.workOrderId);
                setSelectedId(row.workOrderId);
              },
            }}
            empty={<ListEmpty title={o.empty} />}
          />
          {selected && <AllocationDetail row={selected} />}
        </>
      )}
    </section>
  );
};
export const EquipmentStatus = ({
  id,
  selfId,
  start,
  end,
}: {
  id: number;
  selfId: number;
  start: string;
  end: string;
}) => {
  const query = useEquipmentOccupancy(id, selfId);
  return (
    <Chip
      size="sm"
      variant="status"
      status={
        query.isError
          ? 'error'
          : query.isFetching
            ? 'idle'
            : query.data && allocationStatus(query.data, start, end) === allocationClearLabel()
              ? 'success'
              : 'warning'
      }
    >
      {query.isError
        ? w.common.loadFailed
        : query.isFetching || !query.data
          ? w.common.loading
          : allocationStatus(query.data, start, end)}
    </Chip>
  );
};
export const EquipmentAssignmentPicker = ({
  source,
  selfId,
  start,
  end,
  onClose,
  onPick,
}: {
  source: ReferenceSource;
  selfId: number;
  start: string;
  end: string;
  onClose: () => void;
  onPick: (row: ReferenceRow) => void;
}) => {
  const [keyword, setKeyword] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const defaultSize = source.pageSize ?? REFERENCE_PAGE_SIZE;
  const [size, setSize] = useState(defaultSize);
  const [selected, setSelected] = useState<ReferenceRow | null>(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const result = useQuery({
    queryKey: [...source.key, 'assignment-picker', term, page, size],
    queryFn: () => source.search(term, page, '', size),
  });
  const occupancy = useEquipmentOccupancy(selected?.id ?? null, selfId);
  const available =
    selected !== null &&
    result.isSuccess &&
    !result.isFetching &&
    result.data.items.some((row) => row.id === selected.id) &&
    occupancy.isSuccess &&
    !occupancy.isFetching &&
    allocationStatus(occupancy.data, start, end) === allocationClearLabel();
  const columns: Column<ReferenceRow>[] = [
    {
      key: 'code',
      header: p.equipmentCode,
      width: '140px',
      align: 'center',
      render: (row) => row.code,
    },
    {
      key: 'name',
      header: p.equipmentName,
      width: '220px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.name}>
          {row.name}
        </CutHint>
      ),
    },
    {
      key: 'status',
      header: p.allocationStatus,
      width: '230px',
      align: 'center',
      render: (row) => <EquipmentStatus id={row.id} selfId={selfId} start={start} end={end} />,
    },
  ];
  return (
    <Dialog
      className="dialog-icon-search"
      open
      size="lg"
      title={p.title}
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {w.common.cancel}
          </Button>
          <Button
            loading={applying}
            disabled={!available || applying}
            onClick={async () => {
              if (!selected || !available) return;
              setApplying(true);
              setError('');
              const latest = await occupancy.refetch();
              setApplying(false);
              if (latest.isError || !latest.data) {
                setError(p.recheck);
                return;
              }
              if (allocationStatus(latest.data, start, end) !== allocationClearLabel()) {
                setError(p.changed);
                return;
              }
              onPick(selected);
            }}
          >
            {w.common.select}
          </Button>
        </>
      }
    >
      <div className="erp-equipment-picker">
        <p>{p.planTime(time(start), time(end))}</p>
        <div className="erp-equipment-picker-search filter-field-surface">
          <div className="field-cell">
            <TextField
              leadingIcon={<Icon name="search" size={18} />}
              label={p.keyword}
              placeholder={ph.equipmentKeyword}
              fullWidth
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  setTerm(keyword.trim());
                  setPage(1);
                  setSelected(null);
                }
              }}
            />
          </div>
          <Button
            variant="outlined"
            onClick={() => {
              setTerm(keyword.trim());
              setPage(1);
              setSelected(null);
            }}
          >
            {p.search}
          </Button>
        </div>
        {result.isError ? (
          <AlertBanner
            variant="error"
            title={p.listFailed}
            action={
              <Button variant="outlined" onClick={() => void result.refetch()}>
                {w.common.retry}
              </Button>
            }
          />
        ) : result.isPending ? (
          <SkeletonText lines={3} />
        ) : (
          <ListTable
            label={p.list}
            storageKey="omf-mes:equipment-assignment-picker:columns"
            columns={columns}
            rows={result.data.items}
            getRowId={(row) => String(row.id)}
            pick={{
              currentId: selected ? String(selected.id) : null,
              label: (row) => p.rowCheck(row.code, row.name),
              onPick: (row) => {
                setSelected(row.id === selected?.id ? null : row);
                setError('');
              },
            }}
            empty={<ListEmpty live title={p.empty} />}
          />
        )}
        <PageNav
          meta={{ page, size, total: result.data?.total ?? 0 }}
          sizes={pageSizesWith(defaultSize)}
          onChangePage={(value) => {
            setPage(value);
            setSelected(null);
          }}
          onChangeSize={(value) => {
            setSize(value);
            setPage(1);
            setSelected(null);
          }}
        />
        {selected && (
          <EquipmentOccupancy
            key={selected.id}
            equipmentId={selected.id}
            selfId={selfId}
            start={start}
            end={end}
            label={`${selected.name} (${selected.code})`}
          />
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Dialog>
  );
};
