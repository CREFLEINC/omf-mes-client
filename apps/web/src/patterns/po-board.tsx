import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

import { isRowPicked, ROW_PICK_SELECTOR } from './row-pick';
import { Segmented } from './segmented';
import { SplitOrientationToggle, type SplitOrientation } from './split-orientation';

/**
 * 발주 목록 · 발주 상세 두 표 배치(W-01-09 입하 예정)가 함께 쓰는 조각.
 * 모양은 app.css `.po-board-*` 가 정한다.
 */

/** 납기·발주일 표기 — `YYYY.MM.DD`(사용자 지시 2026-10-21). 주소·요청은 `YYYY-MM-DD` 그대로다. */
export const formatDotDate = (date: string): string => date.replaceAll('-', '.');

/**
 * 두 표가 창 바닥에서 멈추게 한다(사용자 지시 2026-10-21) — 표 구획의 **창 안 윗변**을 `--split-top` 으로
 * 실어, CSS 가 남은 높이만큼만 쓰고 넘치는 줄은 표 안에서 스크롤한다. 조건 줄이 펼쳐지거나 창 크기가
 * 바뀌면 윗변이 움직이므로 다시 잰다.
 */
/**
 * `remeasureKey` — 표 구획이 다른 요소로 갈아 끼워지는 화면(탭마다 구획이 따로 서는 화면)이 넘긴다. 값이 바뀌면
 * 새 구획을 다시 잰다 — 안 재면 새 구획에 `--split-top` 이 없어 높이가 창 바닥까지 닿지 않는다(#333).
 */
export const useFitToViewport = (remeasureKey?: string) => {
  const splitRef = useRef<HTMLDivElement>(null);
  const aboveRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const split = splitRef.current;
    if (split === null) return;

    const measure = (): void => {
      split.style.setProperty('--split-top', `${String(split.getBoundingClientRect().top)}px`);
    };
    measure();

    /* 시험 환경(jsdom)에는 `ResizeObserver` 가 없다 — 없으면 창 크기 변화만 따른다. */
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (aboveRef.current !== null) observer?.observe(aboveRef.current);
    /* 탭 줄 — 상태 칩이 늦게 붙어 좁은 창에서 두 줄이 되면 표 구획이 내려간다. 그때도 다시 잰다(2026-11-26). */
    const hubBar = split.closest('main')?.querySelector('.hub-bar');
    if (hubBar instanceof HTMLElement) observer?.observe(hubBar);
    window.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [remeasureKey]);

  return { splitRef, aboveRef };
};

/**
 * 칸 안 한 줄 — 넘치면 말줄임. **잘렸을 때만** 마우스를 올리는 즉시 전체 값을 띄운다(사용자 지시 2026-10-21).
 * 브라우저 `title` 은 뜨기까지 늦어 쓰지 않는다. 이름 열이 쓴다(공급사명·품목명·창고 등).
 */
export const OneLine = ({ text }: { text: string }) => {
  const [tip, setTip] = useState<{ left?: number; right?: number; top: number } | null>(null);

  return (
    <span
      className="po-board-one-line"
      aria-label={text}
      onMouseEnter={(event) => {
        const el = event.currentTarget;
        if (el.scrollWidth <= el.clientWidth) return;
        const rect = el.getBoundingClientRect();
        /* 창 오른쪽 절반의 칸은 오른쪽 끝에 맞춰 띄운다 — 창 밖으로 넘치지 않게. */
        setTip(
          rect.left > window.innerWidth / 2
            ? { right: window.innerWidth - rect.right, top: rect.bottom + 4 }
            : { left: rect.left, top: rect.bottom + 4 },
        );
      }}
      onMouseLeave={() => {
        setTip(null);
      }}
    >
      {text}
      {tip !== null && (
        <span className="po-board-tip" role="tooltip" style={tip}>
          {text}
        </span>
      )}
    </span>
  );
};

/** 왼쪽 표가 차지하는 비율의 한계 — 어느 쪽도 읽을 수 없을 만큼 좁아지지 않게. */
const SPLIT_MIN = 0.2;
const SPLIT_MAX = 0.75;
const SPLIT_STEP = 0.02;

const clampRatio = (value: number): number => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, value));

/**
 * 두 표 사이를 끌어 폭을 나눈다(사용자 지시 2026-10-21). 비율은 화면마다 브라우저에 남긴다 —
 * 다시 들어와도 고른 폭이 유지된다. 저장소가 막혀 있으면 기본 비율로 동작한다.
 */
export const usePaneSplit = (storageKey: string, initial = 1 / 3) => {
  const [ratio, setRatio] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem(storageKey));

      return saved > 0 ? clampRatio(saved) : initial;
    } catch {
      return initial;
    }
  });

  const commit = (next: number): void => {
    const value = clampRatio(next);
    setRatio(value);
    try {
      window.localStorage.setItem(storageKey, String(value));
    } catch {
      /* 저장하지 못해도 이번 화면에서는 그대로 쓴다. */
    }
  };

  /** 나란히 설 때의 열 비율, 위아래로 설 때의 행 비율 — `.po-board-split` 이 읽는다. */
  const style = {
    '--split-left': `${String(ratio)}fr`,
    '--split-right': `${String(1 - ratio)}fr`,
    '--split-upper': `${String(ratio)}fr`,
    '--split-lower': `${String(1 - ratio)}fr`,
  } as CSSProperties;

  /*
   * 왼쪽 표를 **완전히 접는다**(사용자 지시 2026-10-24). 접으면 오른쪽 구획이 폭을 다 쓴다. 비율과 같이 브라우저에 남긴다.
   * 위아래로 쌓여도 접힌다 — 목록 자리에 가로 「목록 N건」 탭이 선다(#350 · app.css).
   */
  const collapseKey = `${storageKey}:collapsed`;
  const [collapsed, setCollapsed] = useState<boolean>(() => readFlag(collapseKey));
  /*
   * 상세도 접는다(사용자 지시 2026-12-04 「목록 접기 단추를 반으로 나눠 상세 접기도」). 접으면 목록이 폭(상하 배치면 높이)을
   * 다 쓴다. 목록 접기와 함께 걸리지 않는다 — 한쪽을 접으면 다른 쪽은 펴진다.
   */
  const detailKey = `${storageKey}:detail-collapsed`;
  const [detailCollapsed, setDetailCollapsed] = useState<boolean>(
    () => !readFlag(collapseKey) && readFlag(detailKey),
  );
  const toggleCollapsed = (): void => {
    const next = !collapsed;
    setCollapsed(next);
    writeFlag(collapseKey, next);
    if (next && detailCollapsed) {
      setDetailCollapsed(false);
      writeFlag(detailKey, false);
    }
  };
  const toggleDetailCollapsed = (): void => {
    const next = !detailCollapsed;
    setDetailCollapsed(next);
    writeFlag(detailKey, next);
    if (next && collapsed) {
      setCollapsed(false);
      writeFlag(collapseKey, false);
    }
  };

  /** 막대를 두 번 누르면 화면의 기본 비율로 돌아간다(사용자 선택 2026-12-06 · 손잡이 B안). */
  const reset = (): void => commit(initial);

  return {
    ratio,
    commit,
    reset,
    style,
    collapsed,
    toggleCollapsed,
    detailCollapsed,
    toggleDetailCollapsed,
    /** 목록 제목 줄 「상세 접기」 반쪽에 넘길 것(`PaneCollapse.detail`). */
    detail: { collapsed: detailCollapsed, onToggle: toggleDetailCollapsed },
  };
};

const readFlag = (key: string): boolean => {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};

const writeFlag = (key: string, value: boolean): void => {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* 저장하지 못해도 이번 화면에서는 그대로 쓴다. */
  }
};

/** 목록 접기 — 상태 · 바꾸기와 단추 이름(접기 · 펼치기). `count` 가 있으면 제목 줄 · 접힌 탭에 건수가 선다. */
export interface PaneCollapse {
  collapsed: boolean;
  onToggle: () => void;
  collapseLabel: string;
  expandLabel: string;
  count?: number;
  /** 상세 접기 — 있으면 「목록 접기」 단추가 반으로 나뉘어 오른쪽 반이 상세를 접고 편다(`usePaneSplit().detail`). */
  detail?: { collapsed: boolean; onToggle: () => void };
  /** 목록 · 상세 배치 — 있으면 「목록 접기」 왼쪽에 [좌우 | 상하] 붙임 단추가 선다(사용자 지시 2026-12-04). */
  layout?: { orientation: SplitOrientation; onChange: (next: SplitOrientation) => void };
}

const paneText = messages.common.paneList;

/**
 * 제목 줄 오른쪽 끝 — [좌우 | 상하] 배치 단추와 [목록 | 상세] 접기 단추(사용자 지시 2026-12-04). 예전엔 배치 단추가
 * 탭 막대 오른쪽에 따로 섰다. 접기 단추는 배치 단추와 같은 붙임 단추 모양이고, 보이는 글자는 「목록」 · 「상세」뿐이다 —
 * 하는 일(접기 · 펼치기)은 아이콘과 접근 이름 · 마우스 올림 글이 말한다. 상하 배치면 아이콘이 위 · 아래 칸 모양이다.
 * 제목 줄을 따로 그리는 화면도 이것을 쓴다.
 */
export const PaneListTools = ({ collapse }: { collapse: PaneCollapse }) => {
  const stacked = collapse.layout?.orientation === 'column';
  const detail = collapse.detail;
  const target = useFilterRowSlot();

  const tools = (
    <div className="po-board-list-tools">
      {collapse.layout !== undefined && (
        <SplitOrientationToggle
          orientation={collapse.layout.orientation}
          onChange={collapse.layout.onChange}
          inline
          target={null}
          iconOnly
        />
      )}
      {/* `split-orientation-switch` — 배치 단추와 같은 연한 붙임 단추 모양을 그대로 빌린다(app.css). */}
      <div className="po-board-list-fold split-orientation-switch">
        <div className="segmented is-icon-only" role="group" aria-label={paneText.foldGroup}>
          <button
            type="button"
            /* 켜고 끄는 단추(사용자 지시 2026-12-05) — 접혀 있으면 눌린 칸처럼 채우고, 다시 누르면 양쪽 모두 펴진다. */
            className={`segmented-option po-board-list-collapse${collapse.collapsed ? ' is-selected' : ''}`}
            aria-label={collapse.collapseLabel}
            aria-pressed={collapse.collapsed}
            title={collapse.collapseLabel}
            onClick={collapse.onToggle}
          >
            <Icon name={stacked ? 'top_panel_close' : 'left_panel_close'} size={18} />
          </button>
          {detail !== undefined && (
            <button
              type="button"
              className={`segmented-option po-board-detail-collapse${detail.collapsed ? ' is-selected' : ''}`}
              aria-label={paneText.detailCollapse}
              aria-pressed={detail.collapsed}
              title={paneText.detailCollapse}
              onClick={detail.onToggle}
            >
              <Icon name={stacked ? 'bottom_panel_close' : 'right_panel_close'} size={18} />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (target.slot !== null)
    return (
      <>
        {target.marker}
        {createPortal(tools, target.slot)}
      </>
    );
  return (
    <>
      {target.marker}
      {tools}
    </>
  );
};

/** 접기 단추를 보일 두 구획 — 끌기 막대가 있는 분할 · 끌기 막대 없는 두 칸 · ERP W/O 좌우 배치(app.css 와 같은 고름). */
const FOLDABLE_SPLIT = '.po-board-split, .list-collapsible, .erp-wo-adjustable-grid.is-side';
/**
 * 조회 줄 — 공용 `.filter-bar` 와, 이름이 다른 조회 줄(창고 · Location 조회 줄 · 검사 조회 상자는 상자 자체가 한 줄이다).
 */
const FILTER_ROW =
  '.filter-bar, .warehouse-location-filter-row, .iqc-inspection-search, .pqc-web-search, .oqc-inspection-search';
/** 목록 | 상세 틀의 상세 칸 — 이 안의 줄은 조회 줄로 보지 않는다. */
const DETAIL_PANE = '.list-detail-detail, .board-frame-split > .po-board-pane:last-child';
/** 찾아 오르다 멈출 곳 — 팝업 · 본문 밖으로는 나가지 않는다. */
const SLOT_BOUNDARY = '[role="dialog"], main, body';

/**
 * 칸 격자(grid)로 짠 조회 줄 — 첫 줄 오른쪽에 단추가 들어갈 빈자리가 있으면 그 끝에 띄워 붙이고(`data-fit`), 없으면
 * 한 줄을 따로 써서 오른쪽 끝에 둔다(app.css). 흐르는(flex) 줄은 `margin-left: auto` 로 저절로 끝에 붙는다.
 */
const fitFilterRowSlot = (box: HTMLElement | null): void => {
  const row = box?.parentElement;
  if (box === null || row === null || row === undefined) return;
  if (window.getComputedStyle(row).display !== 'grid') {
    delete box.dataset.fit;
    return;
  }
  const rowRect = row.getBoundingClientRect();
  const items = [...row.children]
    .filter((child) => child !== box)
    .map((child) => child.getBoundingClientRect())
    .filter((rect) => rect.width > 0);
  if (items.length === 0) return;
  /* 첫 줄 = 맨 위 칸과 세로로 겹치는 칸 — 아래에 붙인 [조회] 같은 칸도 든다. */
  const firstTop = Math.min(...items.map((rect) => rect.top));
  const firstBottom = Math.min(
    ...items.filter((rect) => rect.top < firstTop + 1).map((rect) => rect.bottom),
  );
  const firstRow = items.filter((rect) => rect.top < firstBottom - 1);
  const used = Math.max(...firstRow.map((rect) => rect.right));
  const bottom = Math.max(...firstRow.map((rect) => rect.bottom));
  if (rowRect.right - used >= box.offsetWidth + 12) {
    box.dataset.fit = 'true';
    box.style.top = `${String(Math.round(bottom - rowRect.top - box.offsetHeight))}px`;
  } else {
    delete box.dataset.fit;
    box.style.removeProperty('top');
  }
};

/**
 * 보기 방식 단추를 조회 줄 오른쪽 끝으로 옮길 자리(사용자 지시 2026-12-05 「전체적으로 다 이렇게」). 제목 줄에 둔 표식에서
 * 위로 오르며 가장 가까운 조회 줄(`FILTER_ROW`)을 찾고, 그 줄 끝에 이 목록 몫의 상자를 붙인다. 조회 줄이 없는 화면은 종전처럼
 * 제목 줄에 둔다.
 */
const useFilterRowSlot = (): { marker: ReactNode; slot: HTMLElement | null } => {
  const markerRef = useRef<HTMLSpanElement>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  /* 자리를 찾아 붙인다 — 같은 줄에 이미 붙어 있으면 그대로 둔다. */
  const place = (): void => {
    const marker = markerRef.current;
    if (marker === null || !marker.isConnected) return;
    const box = boxRef.current;
    const shown = (candidate: HTMLElement): boolean => {
      for (let el: HTMLElement | null = candidate; el !== null; el = el.parentElement) {
        if (el.hidden || window.getComputedStyle(el).display === 'none') return false;
      }
      return true;
    };
    /* 보이는 줄만 · 다른 목록이 먼저 차지한 줄은 건너뛴다(한 화면 두 목록). */
    /*
     * 상세 칸 안의 줄은 조회 줄이 아니다 — 상세가 값 표기에 `.filter-bar` 를 빌려 쓰면, 줄을 고를 때 보기 단추가 조회 상자에서
     * 상세 머리로 옮겨 갔다(공급사 반품 · 폐기 품의, 사용자 보고 2026-12-06).
     */
    const usable = (candidate: HTMLElement): boolean =>
      candidate.closest(DETAIL_PANE) === null &&
      shown(candidate) &&
      [...candidate.children].every(
        (child) => !child.classList.contains('filter-view-tools') || child === box,
      );
    let node: HTMLElement | null = marker.parentElement;
    let row: HTMLElement | null = null;
    while (node !== null) {
      row = [...node.querySelectorAll<HTMLElement>(FILTER_ROW)].find(usable) ?? null;
      if (row !== null || node.matches(SLOT_BOUNDARY)) break;
      node = node.parentElement;
    }

    if (box !== null && row !== null && box.parentElement === row) return;
    box?.remove();
    boxRef.current = null;
    if (row === null) {
      setSlot(null);
      return;
    }
    const next = document.createElement('div');
    next.className = 'filter-view-tools';
    if (marker.closest(FOLDABLE_SPLIT) !== null) next.dataset.fold = 'true';
    row.appendChild(next);
    boxRef.current = next;
    setSlot(next);
  };

  useLayoutEffect(() => {
    place();
    fitFilterRowSlot(boxRef.current);
  });

  /* 조회 줄이 늦게 서거나 다시 그려지면(자료가 온 뒤 등) 붙인 상자가 떨어져 나간다 — 바뀜을 지켜보다 다시 붙인다. */
  useLayoutEffect(() => {
    const scope = markerRef.current?.closest(SLOT_BOUNDARY) ?? document.body;
    let frame = 0;
    const observer = new MutationObserver(() => {
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const box = boxRef.current;
        if (box === null || !box.isConnected) place();
        fitFilterRowSlot(boxRef.current);
      });
    });
    observer.observe(scope, { childList: true, subtree: true });
    /* 창 폭이 바뀌면 첫 줄 빈자리도 바뀐다(시험 환경엔 없을 수 있다). */
    const resize =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            fitFilterRowSlot(boxRef.current);
          });
    resize?.observe(scope);
    return () => {
      observer.disconnect();
      resize?.disconnect();
      if (frame !== 0) window.cancelAnimationFrame(frame);
      boxRef.current?.remove();
      boxRef.current = null;
    };
  }, []); // 붙일 때 한 번만 지켜보기 시작한다.

  return { marker: <span ref={markerRef} className="po-board-list-tools-marker" hidden />, slot };
};

/**
 * 목록 제목 줄(omf-all-around#350 시안) — 「수주 목록 12건 … [좌우 | 상하] [목록 | 상세]」. 목록 구획 맨 위에 둔다.
 * 「목록 접기」는 늘 보이고, 이 줄이 있는 두 구획에서는 막대 위 작은 원 접기 단추를 감춘다(app.css). 상세를 접으면
 * 줄에 `data-detail-collapsed` 가 붙고 app.css 가 그 분할의 막대 · 상세를 감춘다.
 */
export const PaneListHead = ({
  title,
  collapse,
  titleId,
  className,
  children,
  action,
}: {
  /** 빈 글이면 제목을 두지 않는다(제목을 걷은 목록 — 건수 · 단추만). */
  title: string;
  collapse: PaneCollapse;
  /** 목록 구획이 `aria-labelledby` 로 제목을 가리킬 때. */
  titleId?: string;
  /** 제목 줄에 붙일 화면 고유 이름(종전 머리줄 모양을 잇는다). */
  className?: string;
  /** 제목 줄에 함께 두던 것(안내 · 갱신 등) — 건수 뒤, 「목록 접기」 앞에 선다. */
  children?: ReactNode;
  /**
   * 목록에 새 줄을 더하는 단추(「+ 단말 추가」 등) — 제목 줄 맨 오른쪽, 배치 · 접기 단추 뒤 세로선 너머에 선다
   * (사용자 결정 2026-12-05 시안 C). 조회 줄에는 두지 않는다.
   */
  action?: ReactNode;
}) => (
  <div
    className={className === undefined ? 'po-board-list-head' : `po-board-list-head ${className}`}
    data-detail-collapsed={collapse.detail?.collapsed === true ? 'true' : undefined}
  >
    {title !== '' && (
      <h2 className="pane-title" id={titleId}>
        {title}
      </h2>
    )}
    {collapse.count !== undefined && (
      <span className="po-board-list-count">{paneText.count(collapse.count)}</span>
    )}
    {children}
    <PaneListTools collapse={collapse} />
    {action !== undefined && <div className="po-board-list-action">{action}</div>}
  </div>
);

/**
 * 목록에 새 줄을 더하는 단추 — 「+ 단말」처럼 + 뒤에 만들 대상만 적는다(+ 가 추가의 뜻 · 사용자 결정 2026-12-05).
 * `PaneListHead` 의 `action` 에 넣는다 — 모든 메뉴가 같은 작은 빨간 채운 단추다.
 */
export const ListAddButton = ({
  label,
  onClick,
  disabled,
  className,
}: {
  /** 만들 대상 이름만(「단말」 · 「사용자」). */
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) => (
  <Button
    size="sm"
    className={className}
    leadingIcon={<Icon name="add" size={18} aria-hidden />}
    disabled={disabled}
    onClick={onClick}
  >
    {label}
  </Button>
);

/**
 * 접힌 목록 상자 — 막대 자리(`.po-board-gutter`)의 부모가 두 구획을 담은 상자이고, 그 안에서 제목 줄(`PaneListHead`)을
 * 바로 품은 칸이 목록이다(없으면 첫 칸). 접혀도 목록은 그려진 채 CSS 로만 감춰져 있다.
 */
const foldedListOf = (anchor: Element | null): Element | null => {
  const box = anchor?.closest('.po-board-gutter')?.parentElement;
  if (box == null) return null;
  const panes = [...box.children];

  return (
    panes.find((pane) =>
      [...pane.children].some((child) => child.classList.contains('po-board-list-head')),
    ) ??
    panes[0] ??
    null
  );
};

/**
 * 목록의 줄 고르는 자리 — 줄마다 하나(한 줄에 둘이면 앞의 것). 고른 줄이 있으면 그 표의 줄만, 없으면 첫 표의 줄만 센다
 * (상자 안의 다른 표가 섞이지 않게). 잠긴 단추는 건너뛴다.
 */
const rowPickersOf = (list: Element): HTMLElement[] => {
  const all = [...list.querySelectorAll<HTMLElement>(ROW_PICK_SELECTOR)].filter(
    (picker) => !(picker instanceof HTMLButtonElement && picker.disabled),
  );
  const table = (all.find(isRowPicked) ?? all[0])?.closest('table') ?? null;
  const rows = new Set<Element>();

  return all.filter((picker) => {
    if (table !== null && picker.closest('table') !== table) return false;
    const row = picker.closest('tr') ?? picker;
    if (rows.has(row)) return false;
    rows.add(row);
    return true;
  });
};

/**
 * 감춘 목록에서 고른 줄의 자리(`index`, 없으면 -1)와 줄 수 — 고르기 · 쪽 넘김 · 다시 받기로 목록이 바뀌면 다시 센다.
 * `step` 은 고른 줄의 앞뒤 줄의 고르는 자리를 누른다 — 화면이 줄을 누를 때와 같은 길이다(저장 안 한 입력의 확인 창 등).
 */
const useListStep = (anchor: RefObject<HTMLElement | null>) => {
  const [place, setPlace] = useState({ index: -1, count: 0 });

  useEffect(() => {
    /* 두 구획 상자를 지켜본다 — 화면이 목록 칸을 갈아 끼워도 놓치지 않게 읽을 때마다 목록 칸을 다시 찾는다. */
    const box = anchor.current?.closest('.po-board-gutter')?.parentElement;
    if (box == null) return undefined;
    const read = (): void => {
      const list = foldedListOf(anchor.current);
      const pickers = list === null ? [] : rowPickersOf(list);
      const index = pickers.findIndex(isRowPicked);
      setPlace((prev) =>
        prev.index === index && prev.count === pickers.length
          ? prev
          : { index, count: pickers.length },
      );
    };
    read();
    const watcher = new MutationObserver(read);
    watcher.observe(box, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-current', 'aria-pressed', 'aria-selected', 'disabled'],
    });

    return () => watcher.disconnect();
  }, [anchor]);

  const step = (delta: 1 | -1): void => {
    const list = foldedListOf(anchor.current);
    if (list === null) return;
    const pickers = rowPickersOf(list);
    const index = pickers.findIndex(isRowPicked);
    /* 고른 줄이 없으면 ▼ 가 첫 줄을 고른다. */
    pickers[index < 0 ? 0 : index + delta]?.click();
  };

  return { ...place, step };
};

/**
 * 접힌 「목록」 탭 아래 [▲ | 위치 | ▼](사용자 선택 2026-12-09 시안 B) — 목록을 펴지 않고 앞뒤 줄로 옮겨 상세를 본다.
 * 모양은 [좌우 | 상하] 붙임 단추와 같은 연한 테두리다. 좌우면 탭 아래 세로로, 상하면 「목록 N건」 오른쪽에 가로로 선다(app.css).
 * 고를 줄이 없는 목록(빈 목록 · 줄을 고르지 않는 표)이면 서지 않는다.
 */
const ListStep = ({ anchor }: { anchor: RefObject<HTMLElement | null> }) => {
  const { index, count, step } = useListStep(anchor);
  if (count === 0) return null;

  return (
    <div className="po-board-list-step" role="group" aria-label={paneText.stepGroup}>
      <button
        type="button"
        aria-label={paneText.stepPrev}
        title={paneText.stepPrev}
        disabled={index <= 0}
        onClick={() => step(-1)}
      >
        <Icon name="keyboard_arrow_up" size={18} aria-hidden />
      </button>
      <span className="po-board-list-step-place" title={paneText.stepPosition(index + 1, count)}>
        <b>{index < 0 ? '—' : index + 1}</b>
        <span className="po-board-list-step-slash" aria-hidden>
          /
        </span>
        <span>{count}</span>
      </span>
      <button
        type="button"
        aria-label={paneText.stepNext}
        title={paneText.stepNext}
        disabled={index >= count - 1}
        onClick={() => step(1)}
      >
        <Icon name="keyboard_arrow_down" size={18} aria-hidden />
      </button>
    </div>
  );
};

/** 접힌 「목록」 탭과 그 아래 줄 이동 — 접혀 있을 때만 그린다. */
const FoldedListTab = ({ collapse }: { collapse: PaneCollapse }) => {
  const tabRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={tabRef}
        type="button"
        className="po-board-list-tab"
        aria-label={collapse.expandLabel}
        aria-expanded={false}
        /* 좌우로 설 때는 세로 탭이 좁아 건수를 감춘다 — 마우스를 올리면 함께 읽힌다(app.css). */
        title={
          collapse.count === undefined
            ? collapse.expandLabel
            : `${collapse.expandLabel} (${paneText.count(collapse.count)})`
        }
        onClick={collapse.onToggle}
      >
        <span className="po-board-list-tab-body">
          <Icon
            name={collapse.layout?.orientation === 'column' ? 'top_panel_open' : 'left_panel_open'}
            size={16}
          />
          <b>{paneText.tab}</b>
          {collapse.count !== undefined && (
            <span className="po-board-list-count">{paneText.count(collapse.count)}</span>
          )}
        </span>
      </button>
      <ListStep anchor={tabRef} />
    </>
  );
};

/**
 * 접힌 「목록」 탭(#350) — 막대 자리(`PaneSplitter`) 안, 목록 구획 바로 뒤에 선다. 접혀 있을 때만 그린다.
 * 탭 아래(상하 배치면 오른쪽)에 앞뒤 줄로 옮기는 [▲ | 위치 | ▼]가 붙는다.
 */
export const ListCollapseTab = ({ collapse }: { collapse: PaneCollapse }) =>
  collapse.collapsed ? <FoldedListTab collapse={collapse} /> : null;

/**
 * 두 구획 사이의 **막대 자리** — 끌기 막대와, 왼쪽 표를 접고 펴는 단추(사용자 지시 2026-10-24).
 *
 * 끌기 막대는 마우스·터치로 끌고, 초점을 두고 ←·→ 로도 옮긴다. 접은 동안은 끌 것이 없어 막대를 두지 않고 펼치는 단추만
 * 선다. 단추는 막대 위쪽 끝에 — 끄는 손잡이(가운데)와 겹치지 않게. 창이 좁아 위아래로 쌓일 때는 CSS 가 통째로 감춘다.
 * `horizontal` 이면 위아래 배치의 가로 막대다 — 위아래로 끌고 ↑·↓ 로 옮긴다(사용자 지시 2026-10-27 · #193).
 */
export const PaneSplitter = ({
  label,
  ratio,
  onChange,
  onReset,
  orientation = 'vertical',
  collapse,
}: {
  label: string;
  ratio: number;
  onChange: (ratio: number) => void;
  /** 있으면 막대를 두 번 눌러 기본 비율로 돌아간다(`usePaneSplit().reset`). */
  onReset?: () => void;
  orientation?: 'vertical' | 'horizontal';
  /** 있으면 접기 단추가 선다. 이름은 단추가 할 일(접기 · 펼치기)이다. */
  collapse?: PaneCollapse;
}) => (
  <div
    className="po-board-gutter"
    data-collapsed={collapse?.collapsed === true ? 'true' : undefined}
  >
    {collapse !== undefined && (
      <button
        type="button"
        className="po-board-collapse"
        aria-label={collapse.collapsed ? collapse.expandLabel : collapse.collapseLabel}
        aria-expanded={!collapse.collapsed}
        title={collapse.collapsed ? collapse.expandLabel : collapse.collapseLabel}
        onClick={collapse.onToggle}
      >
        <Icon name={collapse.collapsed ? 'left_panel_open' : 'left_panel_close'} size={18} />
      </button>
    )}
    {/*
     * 접힌 뒤 「목록 N건」 탭 — 좌우면 왼쪽 세로 탭, 위아래로 쌓이면 가로 탭(app.css). 위 줄의 작은 원은 그때 감춘다.
     * 끌기 막대 없는 화면의 접힌 탭과 같은 부품이다.
     */}
    {collapse !== undefined && <ListCollapseTab collapse={collapse} />}
    {collapse?.collapsed !== true && (
      <div
        className="po-board-splitter"
        role="separator"
        aria-orientation={orientation}
        aria-label={label}
        /* 마우스를 올리면 무엇을 하는 막대인지 글로도 읽힌다. */
        title={label}
        aria-valuemin={Math.round(SPLIT_MIN * 100)}
        aria-valuemax={Math.round(SPLIT_MAX * 100)}
        aria-valuenow={Math.round(ratio * 100)}
        tabIndex={0}
        onPointerDown={(event) => {
          /* 막대 자리(gutter)의 부모가 두 구획을 담은 상자다. */
          const container = event.currentTarget.parentElement?.parentElement;
          if (container == null) return;
          event.preventDefault();
          const handle = event.currentTarget;
          const rect = container.getBoundingClientRect();
          const move = (moveEvent: PointerEvent): void => {
            onChange(
              orientation === 'horizontal'
                ? (moveEvent.clientY - rect.top) / rect.height
                : (moveEvent.clientX - rect.left) / rect.width,
            );
          };
          const up = (): void => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            document.body.classList.remove('po-board-resizing', 'is-row-resize');
            handle.classList.remove('is-dragging');
          };
          document.body.classList.add('po-board-resizing');
          /* 끄는 동안 커서가 한계(20% · 75%)를 넘어 막대를 벗어나도 강조가 꺼지지 않는다(app.css `.is-dragging`). */
          handle.classList.add('is-dragging');
          if (orientation === 'horizontal') document.body.classList.add('is-row-resize');
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}
        onDoubleClick={onReset}
        onKeyDown={(event) => {
          const [less, more] =
            orientation === 'horizontal' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
          if (event.key === less) {
            event.preventDefault();
            onChange(ratio - SPLIT_STEP);
          }
          if (event.key === more) {
            event.preventDefault();
            onChange(ratio + SPLIT_STEP);
          }
        }}
      />
    )}
  </div>
);

/** 두 구획을 나란히(`side`) 둘지 위아래(`stack`)로 둘지. */
export type PaneLayout = 'side' | 'stack';

/**
 * 목록 · 상세 배치 바꾸기(사용자 지시 2026-10-26 · omf-all-around#186). 고른 배치는 화면마다 브라우저에 남긴다 —
 * 다시 들어와도 같은 배치다. 저장소가 막혀 있으면 나란히 둔다. 창이 1440px 보다 좁으면 CSS 가 늘 위아래로 쌓으므로
 * 이 값은 넓은 창에서만 뜻이 있다(`.po-board-split.is-stacked`).
 */
export const usePaneLayout = (storageKey: string) => {
  const [layout, setLayout] = useState<PaneLayout>(() => {
    try {
      return window.localStorage.getItem(storageKey) === 'stack' ? 'stack' : 'side';
    } catch {
      return 'side';
    }
  });

  const change = (next: PaneLayout): void => {
    setLayout(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      /* 저장하지 못해도 이번 화면에서는 그대로 쓴다. */
    }
  };

  /** 두 구획을 감싼 상자(`.po-board-split`)에 덧붙일 이름. */
  const className = layout === 'stack' ? 'po-board-split is-stacked' : 'po-board-split is-side';

  return { layout, change, className };
};

/**
 * 배치 고르기 — [좌우 | 상하] 붙임 단추(검사 조회·판정 등 목록 · 상세 화면의 배치 단추 `split-orientation.tsx` 와 같은 모양 ·
 * 사용자 지시 2026-10-27 · #193). 예전에는 「⋯」(더보기) 안에 접어 두었는데(관리웹 화면 정리 시안 A · 2026-11-20) 접기를
 * 걷고 늘 보인다(사용자 지시 2026-12-04). 창이 좁아 늘 위아래로 쌓일 때는 CSS 가 감춘다 — 눌러도 바뀌는 것이 없다.
 */
export const PaneLayoutToggle = ({
  layout,
  onChange,
  labels,
}: {
  layout: PaneLayout;
  onChange: (next: PaneLayout) => void;
  /** 묶음 이름(「목록·상세 배치」)과 칸 글자(「좌우」 · 「상하」). */
  labels: { group: string; side: string; stack: string };
}) => (
  <div className="po-board-layout-toggle split-orientation-switch">
    <Segmented
      label={labels.group}
      options={[
        { value: 'side', icon: 'view_column_2', label: labels.side },
        { value: 'stack', icon: 'view_agenda', label: labels.stack },
      ]}
      value={layout}
      onChange={onChange}
    />
  </div>
);
