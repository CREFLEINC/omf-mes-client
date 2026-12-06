import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, useSyncExternalStore, type CSSProperties } from 'react';

import { HubActions, useHubActionsTarget } from './hub-actions';
import type { PaneCollapse } from './po-board';
import { Segmented } from './segmented';

const t = messages.common.inspectionHub;

/**
 * 품질 기준 정보 탭 묶음(검사 기준 · 검사표 기준 · 검사 수준 관리 · 불량·원인코드 · 판정 유형 코드)이 함께 쓰는 배치 저장 키 —
 * 한 탭에서 고른 배치가 다른 탭에도 이어진다(omf-all-around#196 · #208).
 */
export const QUALITY_STANDARD_ORIENTATION_KEY = 'omf-mes:quality-standard-hub:split-orientation';

/** 목록 · 상세 배치 — 좌우(`row`) 또는 상하(`column`). */
export type SplitOrientation = 'row' | 'column';

/**
 * 목록 · 상세 배치를 고르고 브라우저에 남긴다(사용자 지시 2026-10-26 · omf-all-around#185).
 * 다시 들어오거나 다시 로그인해도 같은 배치다. 저장소가 막혀 있으면 좌우다.
 */
export const useSplitOrientation = (
  storageKey: string,
  /** 아직 고른 적이 없을 때의 배치 — 주지 않으면 좌우. 상세가 넓어야 하는 화면(작업 캘린더의 7열 달력)만 상하로 준다(#360). */
  initial: SplitOrientation = 'row',
) => {
  const [orientation, setOrientation] = useState<SplitOrientation>(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      return saved === 'column' || saved === 'row' ? saved : initial;
    } catch {
      return initial;
    }
  });

  const change = (next: SplitOrientation): void => {
    setOrientation(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      /* 저장하지 못해도 이번 화면에서는 그대로 쓴다. */
    }
  };

  /* 상하 배치의 목록 높이(px) — 가운데 막대를 끌어 정한다. 정하지 않았으면 줄 수만큼(CSS 기본)이다. */
  const heightKey = `${storageKey}:list-height`;
  const [listHeight, setListHeight] = useState<number | null>(() => {
    try {
      const saved = Number(window.localStorage.getItem(heightKey));
      return saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });
  const changeListHeight = (next: number): void => {
    const value = Math.round(Math.min(Math.max(next, LIST_MIN), window.innerHeight * 0.8));
    setListHeight(value);
    try {
      window.localStorage.setItem(heightKey, String(value));
    } catch {
      /* 저장하지 못해도 이번 화면에서는 그대로 쓴다. */
    }
  };
  /** 막대를 두 번 누르면 정한 높이를 지워 기본 높이(CSS)로 돌아간다(사용자 선택 2026-12-06 · 손잡이 B안). */
  const resetListHeight = (): void => {
    setListHeight(null);
    try {
      window.localStorage.removeItem(heightKey);
    } catch {
      /* 지우지 못해도 이번 화면에서는 기본 높이로 돌아간다. */
    }
  };
  /** 분할 상자에 싣는다 — 상하 배치의 목록 상자가 읽는다(app.css `--stacked-list-height`). */
  const style = (
    listHeight === null ? {} : { '--stacked-list-height': `${String(listHeight)}px` }
  ) as CSSProperties;

  /*
   * 창이 좁으면 고른 배치와 상관없이 위아래로 쌓인다(app.css). 화면이 그 사실을 알아야 상하 배치의 높이 조절 막대를
   * 그린다 — 몰라서 좌우 막대(좁은 창에선 숨는다)만 남아 조절 손잡이가 빠졌었다(사용자 보고 2026-11-26).
   * 저장한 값은 그대로 두어, 창을 다시 넓히면 고른 배치로 돌아간다.
   */
  const fits = useSideBySideFits();
  const effective: SplitOrientation = fits ? orientation : 'column';

  return {
    orientation: effective,
    change,
    listHeight,
    changeListHeight,
    resetListHeight,
    style,
    /** 목록 제목 줄 [좌우 | 상하]에 넘길 것(`PaneCollapse.layout`). */
    control: { orientation: effective, onChange: change },
  };
};

/** 상하 배치에서 목록이 이보다 낮아지지 않는다(머리줄 + 두어 줄). */
const LIST_MIN = 140;
const HEIGHT_STEP = 24;

/**
 * 상하 배치의 가운데 가로 막대 — 끌면 목록 높이가 바뀐다(사용자 지시 2026-10-26). 초점을 두고 ↑·↓ 로도 옮긴다.
 * 바로 앞 형제(목록 상자)의 지금 높이에서 출발한다.
 */
export const PaneHeightSplitter = ({
  label,
  height,
  onChange,
  onReset,
  collapse,
}: {
  label: string;
  height: number | null;
  onChange: (height: number) => void;
  /** 있으면 막대를 두 번 눌러 기본 높이로 돌아간다(`useSplitOrientation().resetListHeight`). */
  onReset?: () => void;
  /**
   * 있으면 막대 왼쪽 끝에 목록 접기 단추가 선다 — 좌우 배치 막대(`PaneSplitter`)의 단추와 같은 모양(사용자 지시 · #252).
   * 접혀 있으면 끌어도 높이를 바꾸지 않는다(목록이 없다).
   */
  collapse?: PaneCollapse;
}) => (
  <div
    className="inspection-height-splitter"
    role="separator"
    aria-orientation="horizontal"
    aria-label={label}
    title={label}
    tabIndex={0}
    onPointerDown={(event) => {
      const list = event.currentTarget.parentElement?.firstElementChild;
      if (!(list instanceof HTMLElement) || event.button !== 0 || collapse?.collapsed === true)
        return;
      event.preventDefault();
      const handle = event.currentTarget;
      const startY = event.clientY;
      const startHeight = list.getBoundingClientRect().height;
      const move = (moveEvent: PointerEvent): void => {
        onChange(startHeight + moveEvent.clientY - startY);
      };
      const up = (): void => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        document.body.classList.remove('row-resizing');
        handle.classList.remove('is-dragging');
      };
      document.body.classList.add('row-resizing');
      /* 끄는 동안 커서가 막대를 벗어나도 강조가 꺼지지 않는다(app.css `.is-dragging`). */
      handle.classList.add('is-dragging');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    }}
    onDoubleClick={() => {
      if (collapse?.collapsed !== true) onReset?.();
    }}
    onKeyDown={(event) => {
      const list = event.currentTarget.parentElement?.firstElementChild;
      const current =
        height ?? (list instanceof HTMLElement ? list.getBoundingClientRect().height : 0);
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        onChange(current - HEIGHT_STEP);
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        onChange(current + HEIGHT_STEP);
      }
    }}
  >
    {collapse !== undefined && (
      <button
        type="button"
        className="po-board-collapse"
        aria-label={collapse.collapsed ? collapse.expandLabel : collapse.collapseLabel}
        aria-expanded={!collapse.collapsed}
        title={collapse.collapsed ? collapse.expandLabel : collapse.collapseLabel}
        /* 막대 끌기가 시작되지 않게 한다. */
        onPointerDown={(event) => event.stopPropagation()}
        onClick={collapse.onToggle}
      >
        <Icon name={collapse.collapsed ? 'top_panel_open' : 'top_panel_close'} size={18} />
      </button>
    )}
  </div>
);

/** 좌우로 나란히 설 수 있는 창 폭 — 이보다 좁으면 고른 배치와 상관없이 위아래로 쌓인다(app.css `.po-board-split`). */
const SIDE_BY_SIDE_QUERY = '(min-width: 1440px)';

/* 판단할 수 없으면(시험 환경 등 `matchMedia` 가 없거나 모자람) 넓다고 보고 구독도 하지 않는다. */
const wideQuery = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function' ? (window.matchMedia(SIDE_BY_SIDE_QUERY) ?? null) : null;

const subscribeWide = (onChange: () => void): (() => void) => {
  const media = wideQuery();
  if (media === null || typeof media.addEventListener !== 'function') return () => undefined;
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

/** 창이 좌우 배치를 담을 만큼 넓은가. */
export const useSideBySideFits = (): boolean =>
  useSyncExternalStore(
    subscribeWide,
    () => wideQuery()?.matches ?? true,
    () => true,
  );

/** 붙임 단추의 칸 — 묶음 이름이 「목록·상세 배치」라 칸은 「좌우」 · 「상하」만(작업계획 배치 단추와 같다). */
const OPTIONS: readonly { value: SplitOrientation; icon: string; label: string }[] = [
  { value: 'row', icon: 'view_column_2', label: t.layoutSide },
  { value: 'column', icon: 'view_agenda', label: t.layoutStack },
];

/**
 * 배치 단추 — [좌우 | 상하] 붙임 단추(W/O 진행현황 조회의 [표 | 일정]과 같은 연한 회색 모양)로 탭 줄 오른쪽에 늘 선다.
 * 예전에는 「⋯」(더보기) 안에 접어 두었는데(관리웹 화면 정리 시안 A · 2026-11-20) 접기를 걷었다(사용자 지시 2026-12-04
 * 「접기 처리 제거 · 표/일정 보기 선택 형태로」 — 구매 / 자재 관리 · 품질 관리에 먼저, 같은 날 모든 메뉴로).
 * 탭 묶음 밖(탭 막대가 없는 계정 · 화면만 그린 시험)에서는 자리가 없어 그리지 않는다 — 배치는 좌우다.
 */
export const SplitOrientationToggle = ({
  orientation,
  onChange,
  inline = false,
  target: targetOverride,
  iconOnly = false,
}: {
  /** 글자 없이 아이콘만(목록 제목 줄). */
  iconOnly?: boolean;
  orientation: SplitOrientation;
  onChange: (next: SplitOrientation) => void;
  /**
   * 탭 묶음 밖에서도 그 자리에 세운다(omf-all-around#217) — 주지 않으면 종전처럼 탭 막대에만 서고 묶음 밖에선 그리지 않는다.
   * 묶음 안이면 이 값과 상관없이 탭 막대로 간다.
   */
  inline?: boolean;
  /**
   * 탭 막대 대신 넣을 상자(팝업 제목 줄 · omf-all-around#395). `null` 이면 그 자리에 세운다. 주지 않으면 종전과 같다.
   */
  target?: HTMLElement | null;
}) => {
  const foundTarget = useHubActionsTarget();
  const target = targetOverride === undefined ? foundTarget : targetOverride;
  /* 창이 좁으면 실제로 위아래로 쌓인다 — 눌린 표시도 상하, 좌우는 끈다(사용자 지시 2026-10-29 · #197). */
  const fits = useSideBySideFits();
  if (target === null && !inline) return null;
  const shown: SplitOrientation = fits ? orientation : 'column';
  const group = (
    <div className="split-orientation-switch">
      <Segmented
        label={t.layoutLabel}
        options={OPTIONS.map((option) =>
          !fits && option.value === 'row'
            ? { ...option, disabled: true, title: t.layoutNarrow }
            : option,
        )}
        value={shown}
        onChange={onChange}
        iconOnly={iconOnly}
      />
    </div>
  );

  return target === null ? group : <HubActions target={target}>{group}</HubActions>;
};
