import type { Column } from '@crefle/web-ui';
import { useState, type CSSProperties } from 'react';

/**
 * 표 열 폭 조절(사용자 지시 2026-10-22). 머리칸 오른쪽 끝을 끌면 그 열의 폭이 바뀌고, 두 번 누르면 원래 폭으로
 * 돌아간다. 폭은 표마다 브라우저에 남긴다 — 다시 들어와도 고른 폭이 유지된다. 저장소가 막혀 있으면 기본 폭이다.
 *
 * 폭을 정하지 않은 열(이름 열)은 지금처럼 남는 폭을 흡수한다. 그 열을 끌면 흡수하면서 「적어도 이만큼」이 된다.
 * 흡수하는 열이 여럿이면 끈 열은 고정 폭이 되고 나머지가 흡수한다.
 *
 * 표의 최소 폭(app.css)은 열을 넓힌 만큼 늘고 줄인 만큼 준다 — 이 조각이 감싼 상자에 `--col-grow`(기본 폭과의
 * 차이) · `--col-floor`(고정 폭의 합 + 흡수하는 열이 지킬 폭)를 싣는다.
 */

const COLUMN_MIN = 40;
const COLUMN_MAX = 960;

export type ColumnWidths = Readonly<Record<string, number>>;

const clampWidth = (value: number): number =>
  Math.round(Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, value)));

/** `'96px'` → 96. 폭이 없거나 px 가 아니면 남는 폭을 흡수하는 열이다. */
const pxOf = (width: string | undefined): number | null => {
  if (width === undefined || !width.endsWith('px')) return null;
  const value = Number.parseFloat(width);

  return Number.isFinite(value) ? value : null;
};

const readWidths = (storageKey: string): ColumnWidths => {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}');
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};

    return Object.fromEntries(
      Object.entries(raw)
        .filter((entry): entry is [string, number] => Number.isFinite(entry[1]))
        .map(([key, value]) => [key, clampWidth(value)]),
    );
  } catch {
    return {};
  }
};

export interface ColumnLayout {
  /** 열마다 colgroup 에 줄 폭. 없으면 남는 폭을 흡수한다. */
  widths: Readonly<Record<string, string | undefined>>;
  /** 기본 폭을 가진 열들이 기본보다 넓어진(음수면 좁아진) 합(px). */
  grow: number;
  /** 표가 이보다 좁아지지 않는다(px). */
  floor: number;
  /** 고정 폭 열(남는 폭을 맡지 않는 열)의 폭 합(px) — 이름 열에 남긴 「적어도 이만큼」은 들지 않는다. */
  fixed: number;
}

/** 끈 폭(`overrides`)을 열에 얹는다. 흡수하는 열은 늘 하나 이상 남긴다 — 다 정해지면 첫째 열이 흡수한다. */
export const layoutColumns = (
  columns: readonly { key: string; width?: string }[],
  overrides: ColumnWidths,
): ColumnLayout => {
  const flexKeys = columns.filter((column) => pxOf(column.width) === null).map(({ key }) => key);
  const free = flexKeys.filter((key) => overrides[key] === undefined);
  const absorbers = new Set(free.length > 0 ? free : flexKeys.slice(0, 1));

  const widths: Record<string, string | undefined> = {};
  let grow = 0;
  let floor = 0;
  let fixed = 0;
  for (const column of columns) {
    const base = pxOf(column.width);
    const override = overrides[column.key];
    if (absorbers.has(column.key)) {
      widths[column.key] = undefined;
      floor += override ?? 0;
      continue;
    }
    const width = override ?? base ?? COLUMN_MIN;
    widths[column.key] = `${String(width)}px`;
    floor += width;
    fixed += width;
    if (base !== null) grow += width - base;
  }

  return { widths, grow, floor, fixed };
};

/** 남는 폭을 맡는 열이 다른 열에 밀려도 남기는 폭 — 그 열의 글이 아예 사라지지 않게. */
const ABSORBER_KEEP = 80;

/** 좌우 배치(목록 | 상세)에서 한 열이 넓어질 수 있는 끝 — 칸 안에서 옆으로 넘겨 보므로 한없이 넓히지 않는다(#186). */
const SIDE_COLUMN_MAX = 480;

/**
 * 상하 배치에서 이 열을 넓힐 수 있는 끝(px) — **표 폭을 넓히지 않는 데까지**다(사용자 지시 2026-10-26 · #186 「표가 넘어가는 버그」·
 * 「좌우·상하 배치 동작은 같아야」). 넓힌 만큼 남는 폭을 맡는 열이 줄어들고, 그 열마다 `ABSORBER_KEEP` 은 남긴다.
 * 표 폭은 상자 폭과 지금 표 폭 가운데 큰 쪽이다 — 좁은 칸에서 이미 옆으로 넘기는 표도 더 넓어지지 않는다.
 * 잴 수 없으면(시험 환경) 끝이 없다.
 */
const widestOf = (cell: HTMLTableCellElement): number => {
  const table = cell.closest('table');
  const box = table?.parentElement;
  if (!table || !box || box.clientWidth === 0) return Infinity;

  const heads = Array.from(cell.parentElement?.children ?? []);
  let others = 0;
  Array.from(table.querySelectorAll('col')).forEach((col, index) => {
    if (index === cell.cellIndex) return;
    others +=
      col.style.width === '' ? ABSORBER_KEEP : (heads[index]?.getBoundingClientRect().width ?? 0);
  });

  return Math.max(box.clientWidth, table.getBoundingClientRect().width) - others;
};

/**
 * 그 열의 내용이 다 보이는 폭 — 표를 잠깐 내용 폭 배치로 바꿔 머리칸 폭을 잰다(그리기 전에 되돌려 눈에 보이지 않는다).
 * 지금 그려진 줄(이 쪽)의 가장 긴 값 · 머리 이름 기준이다.
 */
const contentWidthOf = (cell: HTMLTableCellElement): number | null => {
  const table = cell.closest('table');
  if (table === null) return null;
  table.classList.add('col-measuring');
  const width = cell.getBoundingClientRect().width;
  table.classList.remove('col-measuring');
  return Number.isFinite(width) && width > 0 ? Math.ceil(width) : null;
};

/** 표를 옆으로 넘기는 상자 — 표에서 위로 올라가며 처음 만나는, 가로로 넘치는 상자. 없으면 `null`. */
const scrollBoxOf = (table: HTMLTableElement | null): HTMLElement | null => {
  for (let box = table?.parentElement ?? null; box !== null; box = box.parentElement) {
    if (box.scrollWidth > box.clientWidth && getComputedStyle(box).overflowX !== 'visible') {
      return box;
    }
  }
  return null;
};

/**
 * 끄는 동안 손잡이를 상자 안에 둔다(사용자 지시 2026-10-28 「품목명 열을 한 번 늘리면 다시 줄여지지 않는다」) — 표가 칸보다
 * 넓어지면 손잡이가 칸 밖(가로로 넘긴 자리)으로 나가 다시 잡을 수 없었다. 열 끝이 상자 오른쪽을 넘으면 그만큼 옆으로 넘긴다.
 */
const keepEdgeInView = (cell: HTMLTableCellElement): void => {
  const box = scrollBoxOf(cell.closest('table'));
  if (box === null) return;
  const over = cell.getBoundingClientRect().right + EDGE_MARGIN - box.getBoundingClientRect().right;
  if (over > 0) box.scrollLeft += over;
};

/** 손잡이를 상자 끝에서 이만큼 안쪽에 둔다 — 끝에 붙으면 옆 구획의 막대(`po-board-gutter`)에 가려 잡히지 않는다. */
const EDGE_MARGIN = 24;

/**
 * 끌기 손잡이 — 머리칸 오른쪽 끝의 세로 막대. 마우스·터치로 끈다. 읽기 도구에는 감춘다 — 머리칸 이름에
 * 섞이지 않게.
 */
const ColumnResizer = ({
  fitContent,
  freeGrow,
  baseWidth,
  onPreview,
  onResize,
  onReset,
}: {
  /** 끌어 넓힐 때 그 열 데이터의 가장 긴 폭에서 멈춘다. */
  fitContent: boolean;
  /** 배치(상하 · 좌우)와 관계없이 한 열 480px 까지 넓힌다 — 표가 이미 칸보다 넓어도 넓힐 수 있게(옵트인). */
  freeGrow: boolean;
  /** 저장 단위의 지금 폭(px). 표가 상자에 맞춰 늘거나 줄어 보이면 그린 폭과 다르다 — 없으면 그린 폭이다. */
  baseWidth: number | null;
  /** 끄는 동안 — 상태를 바꾸지 않고 화면의 열 폭만 옮긴다(성능 점검 중-8). */
  onPreview: (cell: HTMLTableCellElement, width: number) => void;
  /** 놓을 때 한 번 — 상태 · 저장. */
  onResize: (width: number) => void;
  onReset: () => void;
}) => (
  <span
    className="col-resizer"
    aria-hidden="true"
    onPointerDown={(event) => {
      const cell = event.currentTarget.closest('th');
      if (cell === null || event.button !== 0) return;
      event.preventDefault();
      const startX = event.clientX;
      const drawn = cell.getBoundingClientRect().width;
      const startWidth = baseWidth ?? drawn;
      /* 그린 폭과 저장 폭의 비 — 커서가 움직인 만큼 화면의 칸 끝이 따라오게 저장 단위로 옮긴다(#185). */
      const ratio = drawn > 0 ? startWidth / drawn : 1;
      /* 데이터의 가장 긴 폭까지만(옵트인 · 사용자 지시 2026-10-26 · #185) — 앞서 더 넓혀 둔 열도 잡으면 그 폭을 넘지 못한다. */
      const limit = fitContent ? contentWidthOf(cell) : null;
      /*
       * 배치 고르기(`po-board.tsx` `usePaneLayout`)가 있는 화면은 #186 사용자 지시대로 — 상하 배치는 표가 칸을 넘지 않는
       * 데까지, 좌우 배치는 한 열 480px 까지(표는 칸 안에서 옆으로 넘긴다). 배치 고르기가 없는 구획 틀(`board-frame.tsx` —
       * ERP 데이터 탭 · 품목·BOM 정보)은 표가 칸을 넘지 않는 데까지다(사용자 지시 2026-10-28 「품목명 뒤 열이 잘려 안 보인다」).
       * 그 밖의 화면은 종전 그대로다.
       */
      const split = cell.closest('.po-board-split');
      /*
       * 좌우 배치 — 배치 고르기(`usePaneLayout`)는 `is-side` 를 달고, 검사 화면들의 배치 고르기(`useSplitOrientation`)는
       * 상하일 때만 `is-stacked` 를 단다. 뒤쪽을 상하로 읽으면 이미 칸보다 넓은 표의 열을 하나도 넓히지 못했다
       * (사용자 지시 2026-11-16 · omf-all-around#274 「너비 조정이 안 된다」).
       */
      const isSide =
        split !== null &&
        (split.classList.contains('is-side') ||
          (split.classList.contains('inspection-split') &&
            !split.classList.contains('is-stacked')));
      /*
       * 목록 하나만 있는 구획(`erp-data-list-only-split` — 옆 칸이 없다)은 구획이 없는 화면과 같다 — 표가 옆으로 넘어가므로
       * 「표가 칸을 넘지 않는 데까지」로 묶지 않는다. 묶으면 이미 칸보다 넓은 표는 어느 열도 넓히지 못했다
       * (omf-all-around#376 「너비 조정이 안 된다」). 좌우 · 상하 배치 구획의 한도(#186)는 그대로다.
       */
      const widest =
        split === null || split.classList.contains('erp-data-list-only-split')
          ? Infinity
          : isSide || freeGrow
            ? Math.max(SIDE_COLUMN_MAX, drawn)
            : Math.max(widestOf(cell), drawn);
      /*
       * 두 끝(그린 폭 단위) 가운데 좁은 쪽을 저장 단위로 바꾼다. 다만 지금 폭보다 좁게는 잡지 않는다 — 기본 폭이 내용보다
       * 넓은 열을 넓히려고 끌면 내용 폭으로 줄어들던 문제(사용자 지시 2026-11-16 · omf-all-around#274 「조정이 안 된다」).
       */
      const max = Math.max(drawn, Math.min(limit ?? Infinity, widest)) * ratio;
      /*
       * 끄는 동안은 표를 다시 그리지 않는다(성능 점검 중-8) — 마우스가 움직일 때마다 상태를 바꾸면 큰 표가 줄마다 다시 그려지고
       * 그때마다 저장해 끌기가 끊겼다. 화면의 열 폭만 바로 옮기고, 놓을 때 한 번 상태 · 저장에 넣는다.
       */
      let last: number | null = null;
      const move = (moveEvent: PointerEvent): void => {
        last = Math.min(max, startWidth + (moveEvent.clientX - startX) * ratio);
        onPreview(cell, last);
        /* 새 폭이 그려진 뒤에 잰다. */
        requestAnimationFrame(() => {
          keepEdgeInView(cell);
        });
      };
      const up = (): void => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        document.body.classList.remove('po-board-resizing');
        if (last !== null) onResize(last);
      };
      document.body.classList.add('po-board-resizing');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    }}
    onDoubleClick={onReset}
    /*
     * 정렬하는 열이면 머리칸 전체가 정렬 단추다 — 손잡이를 끌거나 두 번 누른 것이 단추의 누름으로 올라가 정렬이
     * 바뀌지 않게 여기서 멈춘다.
     */
    onClick={(event) => {
      event.stopPropagation();
    }}
  />
);

/**
 * 열마다 끌기 손잡이를 단 열과, 표를 감싼 상자에 줄 `style` 을 낸다.
 * `storageKey` 는 표마다 다르게 — 같은 열 이름이 다른 표에서 다른 폭이어도 섞이지 않게.
 */
export const useColumnWidths = <T,>(
  storageKey: string,
  columns: Column<T>[],
  /** 끌어 넓힐 때 그 열 데이터의 가장 긴 폭에서 멈춘다. 기본은 제한 없음(종전 표). */
  {
    fitContent = false,
    freeGrow = false,
  }: {
    fitContent?: boolean;
    /**
     * 상하 배치에서도 좌우 배치처럼 한 열 480px 까지 넓힌다(옵트인 · 재고 현황 #379). 기본은 종전 — 상하 배치는 표가 칸을
     * 넘지 않는 데까지라, 열이 많아 이미 칸보다 넓은 표는 어느 열도 넓히지 못했다.
     */
    freeGrow?: boolean;
  } = {},
) => {
  const [overrides, setOverrides] = useState<ColumnWidths>(() => readWidths(storageKey));

  /* 끄는 동안 다른 열은 바뀌지 않는다 — 끌기 시작할 때의 값에 그 열만 얹어도 된다. */
  const commit = (next: ColumnWidths): void => {
    setOverrides(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* 저장하지 못해도 이번 화면에서는 그대로 쓴다. */
    }
  };

  const layout = layoutColumns(columns, overrides);

  /*
   * 끄는 동안 화면에만 — 그 열을 넣은 배치를 셈해 표의 `<col>` 폭과 감싼 상자의 폭 변수(`--col-*`)를 바로 쓴다. 놓으면 같은 값이
   * 상태로 들어가 다시 그린다. `<col>` 은 머리칸 차례와 같고, 앞에 고르기 칸 같은 열이 더 있으면 그만큼 민다.
   */
  const preview = (key: string, cell: HTMLTableCellElement, width: number): void => {
    const next = layoutColumns(columns, { ...overrides, [key]: clampWidth(width) });
    const table = cell.closest('table');
    const cols = table?.querySelector(':scope > colgroup')?.children;
    if (table === null || cols === undefined) return;
    const offset = cols.length - columns.length;
    columns.forEach((column, index) => {
      const col = cols[offset + index];
      if (col instanceof HTMLElement) col.style.width = next.widths[column.key] ?? '';
    });
    for (let box = table.parentElement; box !== null; box = box.parentElement) {
      if (box.style.getPropertyValue('--col-grow') === '') continue;
      box.style.setProperty('--col-grow', `${String(next.grow)}px`);
      box.style.setProperty('--col-floor', `${String(next.floor)}px`);
      box.style.setProperty('--col-fixed', `${String(next.fixed)}px`);
      break;
    }
  };

  return {
    columns: columns.map((column): Column<T> => ({
      ...column,
      width: layout.widths[column.key],
      header: (
        <>
          {column.header}
          <ColumnResizer
            fitContent={fitContent}
            freeGrow={freeGrow}
            baseWidth={pxOf(layout.widths[column.key])}
            onPreview={(cell, value) => {
              preview(column.key, cell, value);
            }}
            onResize={(value) => {
              commit({ ...overrides, [column.key]: clampWidth(value) });
            }}
            onReset={() => {
              commit(
                Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== column.key)),
              );
            }}
          />
        </>
      ),
    })),
    style: {
      '--col-grow': `${String(layout.grow)}px`,
      '--col-floor': `${String(layout.floor)}px`,
      '--col-fixed': `${String(layout.fixed)}px`,
    } as CSSProperties,
  };
};
