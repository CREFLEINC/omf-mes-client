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
import { BoardTable } from '../../patterns/board-table';
import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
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

/** 왼쪽 목록 한 쪽 줄 수(시안 W0114 「1–50 / 132」). */
const LIST_PAGE_SIZE = 50;
/** 고를 쪽 크기 — 품질 목록과 같은 10 · 20 · 50건, 기본은 종전대로 50건(주소에 적지 않는다 · #360). */
const LIST_PAGE_SIZES = [10, 20, LIST_PAGE_SIZE] as const;

const NO_PAIRS: Pair[] = [];
const NO_SCOPES: never[] = [];

/**
 * W-01-14 자재 관리 LOT 발행(005 · 피처 014 · omf-all-around#349 · screens/W-01-14.md · 시안 W0114). 「구매 / 자재 관리 ›
 * 입고 관리」 탭 묶음의 한 탭이다(머리 · 탭은 셸이 세운다).
 *
 * ⭐ 왼쪽 공급사·품목은 `GET /logistics/material-lot-pairs` 를 찾기 · 쪽 단위로 받는다 — 발행 여부와 상관없이 조건에
 *    맞는 모든 조합, 할 일 있는 조합이 위(서버 정렬). 공급사 고르기 · 「대기 있는 것만」은 없앴다(시안 확인 거리 3).
 * ⭐ 오른쪽 상세는 POP P-01-01 과 같은 규칙으로 탭 넷을 받는다 — 미출력 탭은 P/O 몫을 만들면서(`DetailPane`).
 * ⛔ **라벨은 여기서 찍지 않는다** — POP 「자재 관리 LOT 라벨」에서만. 일괄 출력도 없다.
 * 주소: 공장(`plant`) · 공급사(`supplier`) · 품목 찾기(`q`) · 쪽(`page`) · 쪽 크기(`size`) · 연 공급사·품목(`open`).
 */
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
  /** 연 줄 — 쪽을 넘겨 목록에서 사라져도 상세는 그대로 둔다. */
  const [openedPair, setOpenedPair] = useState<Pair | null>(null);

  const { session } = useSession();
  const plants = usePlants(session?.scopes ?? NO_SCOPES);
  const plantFieldId = useId();
  const supplierFieldId = useId();
  const searchFieldId = useId();
  const fitSearchRef = useFitPlaceholderWidth(t.filters.itemPlaceholder);
  /* 칸에 친 값 — [조회]를 눌러야 주소(= 걸린 조건)로 간다(다른 탭과 같다). 주소가 바뀌면 따라간다. */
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

  /*
   * 조건은 공장 · 공급사 · 품목(사용자 지시 2026-12-06 — 종전 「찾기」 한 칸을 공급사와 품목으로 나누고 [조회]를 붙였다).
   * 공급사는 서버 `supplierId`, 품목 코드 · 이름은 서버 `q`(부분 일치)로 간다. 공장은 고르면 바로 바뀐다.
   */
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

  /* 잘린 글은 커서를 올리면 전체를 힌트로 보인다(patterns/cut-hint). */
  const cut = (text: string, className?: string) => (
    <CutHint
      text={text}
      className={className === undefined ? 'cut-hint-text' : `cut-hint-text ${className}`}
    >
      {text}
    </CutHint>
  );

  /* 입고 관리 표와 같은 열 짜임 — 공급사 칸이 고르는 단추다. 최근 발행은 조합 목록 `lastIssuedAt`(T051 · 계약 §1). */
  const columns: Column<Pair>[] = [
    {
      key: 'supplierCode',
      header: tl.columns.supplierCode,
      width: '96px',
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
    {
      key: 'uomCode',
      header: tl.columns.baseUom,
      width: '56px',
      render: (pair) => pair.item.baseUomCode,
    },
    {
      key: 'lotSize',
      header: tl.columns.lotSize,
      width: '80px',
      align: 'end',
      render: (pair) => {
        const cells = pairDefaultCells(pair);
        return cut(cells.lotSize, cells.isMissing ? 'mlot-issue-bad' : undefined);
      },
    },
    {
      key: 'packageQty',
      header: tl.columns.packageQty,
      align: 'end',
      width: '100px',
      render: (pair) => cut(pairDefaultCells(pair).packageQty),
    },
    {
      key: 'unprinted',
      header: tp.columns.unprinted,
      width: '72px',
      align: 'end',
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
      align: 'end',
      /* 기본값 · 환산이 없어도 서버가 P/O 줄마다 LOT 하나로 센다(#1204). */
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
        <BoardTable
          label={tl.label}
          /* `:v2` — 열 폭을 값 길이에 맞춰 다시 잡아(사용자 지시 2026-12-06) 앞서 끌어 둔 폭을 버린다. */
          widthKey="omf-mes:material-lot-issue:columns:pairs:v2"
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
            /* 고른 줄을 다시 누르면 고르기를 푼다(#358). */
            onUnpick: () => update({ open: null }),
          }}
        />
        {/* 0건이어도 쪽 이동 줄은 늘 보인다(단추는 잠긴 채 · #360). */}
        <PageNav
          meta={{ page: pageParam, size: pageSize, total }}
          onChangePage={(next) => update({ page: next === 1 ? null : String(next) })}
          sizes={LIST_PAGE_SIZES}
          /* 쪽 이동과 같다 — 첫 쪽부터 그 크기로 다시 받는다. 기본(50)은 주소에 적지 않는다. */
          onChangeSize={(next) =>
            update({ page: null, size: next === LIST_PAGE_SIZE ? null : String(next) })
          }
        />
      </>
    );
  };

  /* 고른 공급사·품목 — 오른쪽 구획. 고르기 전에는 고르라고 말한다(입고 관리와 같다). */
  const detail = (): ReactNode => {
    if (opened === null || plantId === null) {
      return <EmptyState size="sm" title={t.detail.choose} />;
    }
    const group = groupOf(opened);

    return (
      <DetailPane
        /* 고른 줄이 바뀌면 폐기 선택 · 탭을 비운다 — 앞 공급사·품목의 LOT 이 남지 않게. */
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

  /*
   * **입고 관리 짜임**(사용자 지시 2026-11-19) — 위 조회 조건, 왼쪽 공급사·품목 목록(서버 쪽), 오른쪽 고른 공급사·품목의
   * 미입고 P/O 와 탭 넷. 상세는 덮개 창이 아니라 오른쪽 구획에 늘 나온다(`BoardFrame`).
   */
  return (
    <div className="mlot-issue">
      <BoardFrame
        splitKey="omf-mes:material-lot-issue:split"
        initialRatio={0.55}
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
