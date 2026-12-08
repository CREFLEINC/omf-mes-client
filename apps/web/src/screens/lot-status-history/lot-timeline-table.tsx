import { Chip, type ChipStatus, type Column, type SortState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import type { FilterOption } from './lot-filter-bar';
import { codeName, useLotHoldReasonOptions, type LotCodeOption } from './options';
import type { LotTimelineEntry } from './timeline';
import type { LotHoldEventView } from './types';
import { useUomCodeOf, withUom } from './uoms';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { CutHint } from '../../patterns/cut-hint';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav } from '../../patterns/page-nav';
import { LOT_PAGE_SIZES, type LotPageSize } from './filters';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.lotStatusHistory;

const formatDateTime = (value: string): string => formatPlantDateTime(value) ?? value;

/** 칸 안 한 줄 — 넘치면 말줄임하고, 커서를 두면 전체를 띄운다(patterns/cut-hint). */
const OneLine = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);
const formatQty = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);

/** 상태 변경 줄이 품은 보류 가운데 등록 쪽 — 사유는 이 보류의 사유로 적는다. */
const heldOf = (entry: LotTimelineEntry): LotHoldEventView | undefined =>
  entry.kind === 'status'
    ? entry.holds.find((hold) => hold.eventTypeCode === 'HELD')
    : entry.event.eventTypeCode === 'HELD'
      ? entry.event
      : undefined;

const eventLabel = (entry: LotTimelineEntry): string => {
  if (entry.kind === 'status') return t.history.events.statusChanged;
  return entry.event.eventTypeCode === 'HELD' ? t.history.events.held : t.history.events.released;
};

const statusLabel = (options: readonly FilterOption[], code: string): string =>
  options.find((option) => option.value === code)?.label ?? t.values.unlisted(code);

/**
 * 처리 사유 — 보류를 건 줄(혼자 선 보류 등록 · 보류를 걸며 바뀐 상태)은 보류 사유, 그 밖의 상태 변경은 전이의 까닭(합격 ·
 * 불합격 …)이다. 보류 해제와 함께 바뀐 상태는 해제된 보류의 처음 사유(「수입검사 대기」)가 아니라 바뀐 까닭(「합격」)을
 * 적는다(사용자 지시 2026-12-08).
 */
const reasonText = (
  entry: LotTimelineEntry,
  reasons: readonly LotCodeOption[] | undefined,
): string => {
  const held = heldOf(entry);
  if (held !== undefined && held.reasonCode !== null) return codeName(reasons, held.reasonCode);
  if (entry.kind === 'hold') {
    return entry.event.reasonCode === null
      ? t.values.empty
      : codeName(reasons, entry.event.reasonCode);
  }
  /* ⚠ 생성 enum 의 C29 · C30 · C31(005 확정 취소 · 마감 취소 · 등록 해제)은 아직 이름이 없다 — 지금처럼 빈 이름으로 둔다(T111 보고). */
  const transition = (t.history.transitions as Record<string, string>)[
    entry.event.transitionCode
  ] as string;
  return entry.event.reason === null ? transition : `${transition} · ${entry.event.reason}`;
};

/*
 * 구분 칩에 옅은 색을 준다 — 상태 변경·보류 등록·보류 해제를 한눈에 가른다(사용자 지시 2026-09-19). 해제는 끝난 일이라
 * 색을 빼 둔다.
 */
const eventTone = (entry: LotTimelineEntry): ChipStatus => {
  if (entry.kind === 'status') return 'info';
  return entry.event.eventTypeCode === 'HELD' ? 'warning' : 'idle';
};

interface LotTimelineTableProps {
  caption: string;
  entries: readonly LotTimelineEntry[];
  statusOptions: readonly FilterOption[];
  /** 앱 계정 id 로 이름을 푼다. 못 풀면 null. */
  appUserName: (appUserId: number) => string | null;
  empty: ReactNode;
  /** 열 이름을 바꿔 부를 때 — 검사 결과 상세의 「처리 이력」(omf-all-around#217). 없으면 종전 이름. */
  columnLabels?: Partial<Record<LotTimelineColumnKey, string>>;
}

export type LotTimelineColumnKey = 'occurredAt' | 'event' | 'change' | 'actor' | 'reason';

/**
 * 한 LOT 의 변경 이력 표 — LOT 상세의 「LOT 변경 이력」 탭과 검사 결과 상세의 「처리 이력」이 쓴다. 여러 LOT 을 기간으로 찾던
 * 「LOT 상태 이력」 목록은 없앴다(탭 통합 · 사용자 결정 2026-12-08) — 이력은 LOT 을 골라 여기서 본다.
 */
export const LotTimelineTable = ({
  caption,
  entries,
  statusOptions,
  appUserName,
  empty,
  columnLabels = {},
}: LotTimelineTableProps) => {
  const header = { ...t.timeline.columns, ...columnLabels };
  const reasons = useLotHoldReasonOptions();
  const uomCodeOf = useUomCodeOf();
  /*
   * 처리 일시로 오름·내림차순을 고른다(사용자 2026-10-30). 받은 줄은 이미 최신순이라 오름차순은 뒤집기만 한다 — 같은 시각의
   * 줄 순서도 그대로 거꾸로 선다. 머리를 누를 때마다 두 순서를 오간다(표 부품은 내림차순 다음에 정렬 해제를 주므로 그것을
   * 오름차순으로 받는다).
   */
  const [sort, setSort] = useState<SortState>({ key: 'occurredAt', direction: 'descending' });
  const rows = sort.direction === 'ascending' ? [...entries].reverse() : [...entries];
  /* 화면이 쪽을 나눈다 — 받은 이력을 한 번에 다 갖고 있다(사용자 2026-10-30). */
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<LotPageSize>(20);
  /*
   * 처리자 — 기록에 사람이 없으면 「자동」(서버가 스스로 한 일 · LOT 등록 때 거는 수입검사 대기 보류 등 · 사용자 결정
   * 2026-12-08). 사람은 있는데 이름을 못 풀었을 때만 「이름 미확인」이다.
   */
  const actorName = (entry: LotTimelineEntry): string => {
    if (entry.kind === 'hold') {
      const name = entry.event.actorName?.trim() ?? '';
      if (name !== '') return name;
      return entry.event.actorId === null ? t.timeline.actorAuto : t.history.actorUnknown;
    }
    const id = entry.event.changedBy;
    if (id !== null) return appUserName(id) ?? t.history.actorUnknown;
    /* 상태 변경 기록에 사람이 없으면 함께 남은 보류의 처리자를 본다. */
    const holdActor = entry.holds
      .map((hold) => hold.actorName?.trim() ?? '')
      .find((name) => name !== '');
    return holdActor ?? t.timeline.actorAuto;
  };
  /** 보류 한 건이 변경 내용에 보태는 말 — 「500 EA 보류」 · 「전량 보류」(수량을 비운 보류) · 「보류 해제」. */
  const holdText = (hold: LotHoldEventView): string => {
    if (hold.eventTypeCode === 'RELEASED') return t.timeline.change.released;
    return hold.holdQty === null
      ? t.timeline.change.heldFull
      : t.timeline.change.held(withUom(formatQty(hold.holdQty), uomCodeOf(hold.uomId)));
  };
  /*
   * 변경 내용 — 상태가 바뀐 줄은 「검사 대기 → 정상」 뒤에 함께 일어난 보류를 붙이고(「, 보류 해제」), 혼자 선 보류 줄은
   * 그 뒤 LOT 상태와 보류량을 적는다(「검사 대기, 전량 보류」). 빈칸(「—」)으로 두지 않는다(사용자 지시 2026-12-08).
   * 상태는 이 표에서 가장 먼저 읽을 값이라 굵기로 세운다(app.css .lot-timeline-change).
   */
  const changeText = (entry: LotTimelineEntry): ReactNode => {
    const status =
      entry.kind === 'status'
        ? `${
            entry.event.fromStatusCode === null
              ? t.history.initialStatus
              : statusLabel(statusOptions, entry.event.fromStatusCode)
          } → ${statusLabel(statusOptions, entry.event.toStatusCode)}`
        : entry.event.targetLotStatusCode === null
          ? null
          : statusLabel(statusOptions, entry.event.targetLotStatusCode);
    const holds = (entry.kind === 'status' ? entry.holds : [entry.event]).map(holdText).join(', ');
    /* 한 줄로 — 상태와 보류를 위아래로 꺾지 않는다(app.css .lot-timeline-change-line). */
    return (
      <span className="lot-timeline-change-line">
        {status !== null && <span className="lot-timeline-change">{status}</span>}
        {status !== null && holds !== '' && ', '}
        {holds}
      </span>
    );
  };
  /*
   * 열 폭은 값 길이대로 — 변경 내용이 「검사 대기 → 정상, 보류 해제」까지 한 줄에 들어가게 넓히고(사용자 지시 2026-12-08),
   * 남는 폭은 처리 사유가 받는다.
   */
  const columns: Column<LotTimelineEntry>[] = [
    {
      key: 'occurredAt',
      header: header.occurredAt,
      align: 'center',
      width: '140px',
      sortable: true,
      render: (entry) => formatDateTime(entry.occurredAt),
    },
    {
      key: 'event',
      header: header.event,
      align: 'center',
      width: '88px',
      render: (entry) => (
        <Chip variant="status" status={eventTone(entry)} size="sm">
          {eventLabel(entry)}
        </Chip>
      ),
    },
    {
      key: 'change',
      header: header.change,
      width: '204px',
      render: changeText,
    },
    {
      key: 'actor',
      header: header.actor,
      width: '96px',
      render: (entry) => <OneLine text={actorName(entry)} />,
    },
    {
      key: 'reason',
      header: header.reason,
      render: (entry) => <OneLine text={reasonText(entry, reasons.data?.items)} />,
    },
  ];

  /* 열 너비 끌기 · 열 순서 바꾸기 — LOT 목록 표와 같다(사용자 2026-10-30). 너비·순서는 브라우저에 남는다. */
  const storageKey = 'omf-mes:lot-status:columns:timeline';
  const ordered = useColumnOrder(`${storageKey}:order`, columns);
  const resizable = useColumnWidths(storageKey, ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const shownPage = Math.min(page, lastPage);
  return (
    <>
      <div
        ref={fit.ref}
        className="wide-table lot-status-table lot-detail-table"
        style={resizable.style}
      >
        <Table
          density="comfortable"
          caption={caption}
          columns={fit.columns}
          rows={rows.slice((shownPage - 1) * pageSize, shownPage * pageSize)}
          getRowId={(entry) => entry.key}
          empty={empty}
          sort={sort}
          onSortChange={(next: SortState | null) => {
            setSort(next ?? { key: 'occurredAt', direction: 'ascending' });
            setPage(1);
          }}
        />
      </div>
      <PageNav
        sizes={LOT_PAGE_SIZES}
        controlSize="sm"
        buttonSize="md"
        meta={{ page: shownPage, size: pageSize, total: rows.length }}
        onChangePage={setPage}
        onChangeSize={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </>
  );
};
