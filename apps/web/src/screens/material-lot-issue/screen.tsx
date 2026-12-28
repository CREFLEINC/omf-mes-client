import {
  Button,
  Chip,
  type Column,
  EmptyState,
  Icon,
  Skeleton,
  TextField,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { BoardFrame } from '../../patterns/board-frame';
import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { useUomOptions } from '../../patterns/material-lot-batch';
import { useMaterialLotPairs } from '../../patterns/material-lot-precreate';
import { PageNav } from '../../patterns/page-nav';
import { PartnerSelect } from '../../patterns/partner-select';
import { Select } from '../../patterns/select';
import { useSession } from '../../patterns/session';
import { pairDefaultCells } from './defaults-text';
import { DetailPane } from './detail-pane';
import { IssueDialog } from './issue-dialog';
import { usePlants } from './queries';
import {
  formatAt,
  groupKey,
  groupOf,
  pairKey,
  parseGroupKey,
  type Group,
  type Pair,
} from './types';

const t = messages.materialLotIssue;
const tl = t.list;
const tp = t.precreate;

const LIST_PAGE_SIZE = 100;
const LIST_PAGE_SIZES = [10, 20, 50, LIST_PAGE_SIZE] as const;

const NO_PAIRS: Pair[] = [];
const NO_SCOPES: never[] = [];

export const MaterialLotIssueScreen = () => {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const plantParam = searchParams.get('plant') ?? '';
  const query = searchParams.get('q') ?? '';
  const supplierParam = searchParams.get('supplier') ?? '';
  const supplierId = /^\d+$/.test(supplierParam) ? Number(supplierParam) : null;
  const pageParam = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const pageSize =
    LIST_PAGE_SIZES.find((size) => String(size) === searchParams.get('size')) ?? LIST_PAGE_SIZE;
  const openKey = searchParams.get('open');

  const [issueOpen, setIssueOpen] = useState<Group | null>(null);
  const [openedPair, setOpenedPair] = useState<Pair | null>(null);

  const { session } = useSession();
  const plants = usePlants(session?.scopes ?? NO_SCOPES);
  const plantFieldId = useId();
  const supplierFieldId = useId();
  const searchFieldId = useId();
  const fitSearchRef = useFitPlaceholderWidth(t.filters.itemPlaceholder);
  const [draft, setDraft] = useState({ supplier: supplierParam, q: query });
  useEffect(() => {
    setDraft({ supplier: supplierParam, q: query });
  }, [supplierParam, query]);
  const plant =
    plants.data?.find((row) => String(row.plantId) === plantParam) ?? plants.data?.[0] ?? null;
  const plantId = plant?.plantId ?? null;
  const pairs = useMaterialLotPairs(
    plantId === null
      ? null
      : {
          plantId,
          ...(supplierId === null ? {} : { supplierId }),
          q: query,
          page: pageParam,
          size: pageSize,
        },
  );
  const uoms = useUomOptions();

  const update = (patch: Record<string, string | null>): void => {
    const next = new URLSearchParams(searchParams);
    for (const [name, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(name);
      else next.set(name, value);
    }
    setSearchParams(next, { replace: true });
  };

  const rows = pairs.data?.items ?? NO_PAIRS;
  const total = pairs.data?.total ?? 0;
  const openPair = parseGroupKey(openKey);
  const opened: Pair | null =
    openPair === null
      ? null
      : (rows.find(
          (row) =>
            row.supplier.supplierId === openPair.supplierId && row.item.itemId === openPair.itemId,
        ) ?? (openedPair !== null && pairKey(openedPair) === openKey ? openedPair : null));

  const search = (event: FormEvent): void => {
    event.preventDefault();
    update({ supplier: draft.supplier, q: draft.q, page: null, open: null });
    void pairs.refetch();
  };

  const filters = (
    <form className="filter-bar" onSubmit={search}>
      {(plants.data?.length ?? 0) > 1 && (
        <div className="field-cell">
          <label className="field-label" htmlFor={plantFieldId}>
            {t.filters.plant}
          </label>
          <Select
            id={plantFieldId}
            value={plantId === null ? null : String(plantId)}
            options={(plants.data ?? []).map((row) => ({
              value: String(row.plantId),
              label: row.plantName,
            }))}
            onChange={(value) => update({ plant: value, page: null, open: null })}
          />
        </div>
      )}
      <div className="field-cell">
        <label className="field-label" htmlFor={supplierFieldId}>
          {t.filters.supplier}
        </label>
        <PartnerSelect
          id={supplierFieldId}
          roleTypeCode="SUPPLIER"
          leadingOptions={[{ value: '', label: t.filters.supplierAll }]}
          value={draft.supplier}
          onChange={(value) => setDraft((prev) => ({ ...prev, supplier: value ?? '' }))}
        />
      </div>
      <div className={`field-cell mlot-issue-search ${FIT_PLACEHOLDER_CLASS}`}>
        <label className="field-label" htmlFor={searchFieldId}>
          {t.filters.item}
        </label>
        <TextField
          leadingIcon={<Icon name="search" size={18} />}
          ref={fitSearchRef}
          id={searchFieldId}
          placeholder={t.filters.itemPlaceholder}
          type="search"
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
        />
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{messages.common.search}</Button>
        </div>
      </div>
    </form>
  );

  const cut = (text: string, className?: string) => (
    <CutHint
      text={text}
      className={className === undefined ? 'cut-hint-text' : `cut-hint-text ${className}`}
    >
      {text}
    </CutHint>
  );

  const columns: Column<Pair>[] = [
    {
      key: 'supplierCode',
      header: tl.columns.supplierCode,
      width: '96px',
      align: 'center',
      render: (pair) => cut(pair.supplier.code, 'mlot-issue-code'),
    },
    {
      key: 'supplier',
      header: tl.columns.supplierName,
      width: '160px',
      render: (pair) => cut(pair.supplier.name),
    },
    {
      key: 'itemCode',
      header: tl.columns.itemCode,
      width: '128px',
      render: (pair) => cut(pair.item.code, 'mlot-issue-code'),
    },
    {
      key: 'itemName',
      header: tl.columns.item,
      render: (pair) => cut(pair.item.name),
    },
    itemSpecColumn((row) => ({ itemCode: row.item.code })),
    {
      key: 'uomCode',
      header: tl.columns.baseUom,
      width: '56px',
      align: 'center',
      render: (pair) => pair.item.baseUomCode,
    },
    {
      key: 'lotSize',
      header: tl.columns.lotSize,
      width: '80px',
      align: 'center',
      render: (pair) => {
        const cells = pairDefaultCells(pair);
        return cut(cells.lotSize, cells.isMissing ? 'mlot-issue-bad' : undefined);
      },
    },
    {
      key: 'packageQty',
      header: tl.columns.packageQty,
      align: 'center',
      width: '100px',
      render: (pair) => cut(pairDefaultCells(pair).packageQty),
    },
    {
      key: 'unprinted',
      header: tp.columns.unprinted,
      width: '72px',
      align: 'center',
      render: (pair) =>
        pair.unprintedCount > 0 ? (
          <Chip size="sm" status="info">
            {String(pair.unprintedCount)}
          </Chip>
        ) : (
          <span className="field-note">0</span>
        ),
    },
    {
      key: 'creatable',
      header: tp.columns.creatable,
      width: '84px',
      align: 'center',
      render: (pair) =>
        pair.creatableCount > 0 ? (
          <Chip size="sm" status="idle">
            {String(pair.creatableCount)}
          </Chip>
        ) : (
          <span className="field-note">0</span>
        ),
    },
    {
      key: 'lastIssued',
      header: tl.columns.lastIssued,
      align: 'center',
      width: '112px',
      render: (pair) => formatAt(pair.lastIssuedAt) ?? '—',
    },
  ];

  const table = (): ReactNode => {
    if (plants.isError || pairs.isError) {
      const error = plants.error ?? pairs.error;
      return (
        <LoadErrorAlert
          error={error}
          onRetry={() => void (plants.isError ? plants.refetch() : pairs.refetch())}
        />
      );
    }
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null) return <EmptyState size="sm" title={t.noPlant} />;
    if (pairs.isPending) return <Skeleton variant="rect" height="16rem" />;

    return (
      <>
        <ListTable
          label={tl.label}
          storageKey="omf-mes:material-lot-issue:columns:pairs:v2"
          minWidth="70rem"
          columns={columns}
          rows={rows}
          getRowId={pairKey}
          empty={<ListEmpty title={tl.empty} />}
          pick={{
            columnKey: 'supplier',
            label: (pair) => tl.open(pair.supplier.name, `${pair.item.code} ${pair.item.name}`),
            currentId: openKey,
            onPick: (pair) => {
              setOpenedPair(pair);
              update({ open: pairKey(pair) });
            },
            onUnpick: () => update({ open: null }),
          }}
        />
        <PageNav
          meta={{ page: pageParam, size: pageSize, total }}
          onChangePage={(next) => update({ page: next === 1 ? null : String(next) })}
          sizes={LIST_PAGE_SIZES}
          onChangeSize={(next) =>
            update({ page: null, size: next === LIST_PAGE_SIZE ? null : String(next) })
          }
        />
      </>
    );
  };

  const detail = (): ReactNode => {
    if (opened === null || plantId === null) {
      return <EmptyState size="sm" title={t.detail.choose} />;
    }
    const group = groupOf(opened);

    return (
      <DetailPane
        key={groupKey(group)}
        plantId={plantId}
        group={group}
        pair={opened}
        uoms={uoms.data}
        onIssue={() => setIssueOpen(group)}
        onVoided={(result) => {
          const done = result.items.filter((item) => item.voided).length;
          const failed = result.items.length - done;
          toast.show({
            variant: failed > 0 ? 'warning' : 'success',
            description: failed > 0 ? t.toast.voidedPartly(done, failed) : t.toast.voided(done),
          });
        }}
        onRevised={(message, tone) => toast.show({ variant: tone, description: message })}
      />
    );
  };

  return (
    <div className="mlot-issue">
      <BoardFrame
        splitKey="omf-mes:material-lot-issue:split"
        splitter={{ label: t.splitter, collapseLabel: t.listCollapse, expandLabel: t.listExpand }}
        above={{
          label: t.filters.label,
          content: <div className="pane po-board-filter">{filters}</div>,
        }}
        list={{
          label: tl.label,
          count: plantId === null || pairs.isPending || pairs.isError ? undefined : total,
          content: table(),
        }}
        detail={{ label: t.detail.label, content: detail(), openKey }}
      />

      {issueOpen !== null && plantId !== null && (
        <IssueDialog
          plantId={plantId}
          groups={[issueOpen]}
          fixed={issueOpen}
          onClose={() => setIssueOpen(null)}
          onIssued={(created, group) => {
            setIssueOpen(null);
            update({ open: groupKey(group) });
            toast.show({ variant: 'success', description: t.toast.issued(created.lots.length) });
          }}
        />
      )}
    </div>
  );
};
