import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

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

  return {
    ratio,
    commit,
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
  const detailLabel = detail?.collapsed === true ? paneText.detailExpand : paneText.detailCollapse;

  return (
    <div className="po-board-list-tools">
      {collapse.layout !== undefined && (
        <SplitOrientationToggle
          orientation={collapse.layout.orientation}
          onChange={collapse.layout.onChange}
          inline
          target={null}
        />
      )}
      {/* `split-orientation-switch` — 배치 단추와 같은 연한 붙임 단추 모양을 그대로 빌린다(app.css). */}
      <div className="po-board-list-fold split-orientation-switch">
        <div className="segmented" role="group" aria-label={paneText.foldGroup}>
          <button
            type="button"
            className="segmented-option po-board-list-collapse"
            aria-label={collapse.collapseLabel}
            aria-expanded={!collapse.collapsed}
            title={collapse.collapseLabel}
            onClick={collapse.onToggle}
          >
            <Icon name={stacked ? 'top_panel_close' : 'left_panel_close'} size={18} />
            {paneText.tab}
          </button>
          {detail !== undefined && (
            <button
              type="button"
              className="segmented-option po-board-detail-collapse"
              aria-label={detailLabel}
              aria-expanded={!detail.collapsed}
              title={detailLabel}
              onClick={detail.onToggle}
            >
              <Icon
                name={
                  stacked
                    ? detail.collapsed
                      ? 'bottom_panel_open'
                      : 'bottom_panel_close'
                    : detail.collapsed
                      ? 'right_panel_open'
                      : 'right_panel_close'
                }
                size={18}
              />
              {paneText.detailTab}
            </button>
          )}
        </div>
      </div>
    </div>
  );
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
 * 끌기 막대가 없는 좌우 두 칸 화면의 접힌 「목록」 탭(#350). 목록 구획 바로 뒤에 둔다 — 접혀 있을 때만 선다.
 * 그 두 칸 상자에 `list-collapsible` 과 `data-left-collapsed` 를 달면 app.css 가 왼쪽 28px 탭 + 상세로 바꾼다.
 */
export const ListCollapseTab = ({ collapse }: { collapse: PaneCollapse }) =>
  collapse.collapsed ? (
    <button
      type="button"
      className="po-board-list-tab"
      aria-label={collapse.expandLabel}
      aria-expanded={false}
      /* 좌우로 설 때는 세로 탭이 좁아 건수를 감춘다 — 마우스를 올리면 함께 읽힌다(app.css). */
      title={
        collapse.count === undefined
          ? collapse.expandLabel
          : `${collapse.expandLabel} (${messages.common.paneList.count(collapse.count)})`
      }
      onClick={collapse.onToggle}
    >
      <span className="po-board-list-tab-body">
        <Icon
          name={collapse.layout?.orientation === 'column' ? 'top_panel_open' : 'left_panel_open'}
          size={16}
        />
        <b>{messages.common.paneList.tab}</b>
        {collapse.count !== undefined && (
          <span className="po-board-list-count">
            {messages.common.paneList.count(collapse.count)}
          </span>
        )}
      </span>
    </button>
  ) : null;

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
  orientation = 'vertical',
  collapse,
}: {
  label: string;
  ratio: number;
  onChange: (ratio: number) => void;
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
          };
          document.body.classList.add('po-board-resizing');
          if (orientation === 'horizontal') document.body.classList.add('is-row-resize');
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}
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
