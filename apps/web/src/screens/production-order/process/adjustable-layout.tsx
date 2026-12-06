import { createPortal } from 'react-dom';
import {
  Children,
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  PaneSplitter,
  usePaneSplit,
  type PaneCollapse,
  type PaneLayout,
} from '../../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../../patterns/split-orientation';
import { Segmented } from '../../../patterns/segmented';
import { useObservedWidth } from './observed-width';

const LayoutOrientation = createContext<PaneLayout>('side');
export const useAdjustableOrientation = () => useContext(LayoutOrientation);
/**
 * 목록 접기(#350) — 목록이 제목 줄에 「목록 접기 | 상세 접기」를 단다(좌우로 설 때만 보인다 · app.css). 접을 수 없으면 `null`.
 */
const LayoutCollapse = createContext<PaneCollapse | null>(null);
export const useAdjustableCollapse = () => useContext(LayoutCollapse);
/**
 * 접을 수 있는 목록이면 [좌우 | 상하] 배치 단추를 목록 제목 줄 「목록 접기」 왼쪽에 둔다(사용자 지시 2026-12-04) — 목록이 이것을
 * 제목 줄에 넣는다. 그 밖이면 `null`(배치 단추는 틀 위 · 도구 자리에 그대로 선다).
 */
const LayoutTools = createContext<ReactNode>(null);
export const useAdjustableLayoutTools = () => useContext(LayoutTools);

/** 배치와 비율만 바꾼다. 저장 중인 편집 상태와 선택 대상은 그대로 유지한다. */
export const AdjustableLayout = ({
  storageKey,
  label,
  initial = 'side',
  ratio = 0.5,
  className = '',
  collapsible = false,
  count,
  toolsTargetId,
  children,
}: {
  storageKey: string;
  label: string;
  initial?: PaneLayout;
  ratio?: number;
  className?: string;
  collapsible?: boolean;
  /** 목록 건수 — 접힌 「목록」 탭에 함께 선다. */
  count?: number;
  toolsTargetId?: string;
  children: ReactNode;
}) => {
  const [layout, setLayout] = useState<PaneLayout>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved === 'side' || saved === 'stack' ? saved : initial;
    } catch {
      return initial;
    }
  });
  const [toolsTarget, setToolsTarget] = useState<HTMLElement | null>(null);
  /* 자리(보기 전환 옆)는 보기를 바꾸면 새로 그려진다 — 그릴 때마다 다시 찾는다(같으면 상태는 그대로). */
  useLayoutEffect(() => {
    const next = toolsTargetId ? document.getElementById(toolsTargetId) : null;
    setToolsTarget((current) => (current === next ? current : next));
  });
  const split = usePaneSplit(`${storageKey}:ratio`, ratio);
  const height = useSplitOrientation(`${storageKey}:height`);
  /* 좌우로 설 만큼 넓은가 — 재지 못하면(폭 0) 넓다고 본다. 요소가 새로 그려져도 다시 잰다(`useObservedWidth`). */
  const grid = useObservedWidth<HTMLDivElement>();
  const fits = grid.width === 0 || grid.width >= 720;
  const side = layout === 'side' && fits;
  const collapse: PaneCollapse | null = collapsible
    ? {
        collapsed: split.collapsed,
        onToggle: split.toggleCollapsed,
        collapseLabel: '목록 접기',
        expandLabel: '목록 펼치기',
        count,
        detail: split.detail,
      }
    : null;
  const listCollapsed = side && collapsible && split.collapsed;
  const detailCollapsed = side && collapsible && split.detailCollapsed;
  const panes = Children.toArray(children);
  const layoutTools = (
    <div className="erp-wo-layout-tools" hidden={!fits}>
      {/* 배치 전환은 보기 전환과 같은 공용 붙임 단추(사용자 결정 2026-12-02 「A」). */}
      <Segmented
        label={`${label} 배치`}
        iconOnly
        options={[
          /* 묶음 이름이 「… 배치」라 칸은 「좌우」 · 「상하」만(사용자 지시 2026-12-02). */
          { value: 'side', label: '좌우', icon: 'view_column_2' },
          { value: 'stack', label: '상하', icon: 'view_agenda' },
        ]}
        value={layout}
        onChange={(next: PaneLayout) => {
          setLayout(next);
          try {
            localStorage.setItem(storageKey, next);
          } catch {
            /* 이번 화면에서는 선택한 배치를 유지한다. */
          }
        }}
      />
    </div>
  );
  return (
    <section className="erp-wo-adjustable" aria-label={label}>
      {collapsible ? null : toolsTarget ? createPortal(layoutTools, toolsTarget) : layoutTools}
      <LayoutOrientation.Provider value={side ? 'side' : 'stack'}>
        <LayoutCollapse.Provider value={collapse}>
          <LayoutTools.Provider value={collapsible ? layoutTools : null}>
            <div
              ref={grid.ref}
              data-left-collapsed={listCollapsed ? 'true' : undefined}
              className={`erp-wo-adjustable-grid ${side ? 'is-side' : 'is-stacked'} ${className}`}
              style={{ ...split.style, ...height.style }}
            >
              <div className="erp-wo-adjustable-first" hidden={listCollapsed}>
                {panes[0]}
              </div>
              {side ? (
                <PaneSplitter
                  label={`${label} 너비 조절`}
                  ratio={split.ratio}
                  onChange={split.commit}
                  onReset={split.reset}
                  collapse={collapse ?? undefined}
                />
              ) : (
                <PaneHeightSplitter
                  label={`${label} 높이 조절`}
                  height={height.listHeight}
                  /* 위 영역이 이미 다 보이면 그보다 더 늘리지 않는다(사용자 지시 2026-11-27). */
                  onChange={(next) => {
                    const first = grid.element.current?.firstElementChild;
                    const content = Array.from(first?.children ?? []).reduce(
                      (sum, child) => sum + child.getBoundingClientRect().height,
                      0,
                    );
                    height.changeListHeight(
                      content > 0 ? Math.min(next, Math.ceil(content)) : next,
                    );
                  }}
                  onReset={height.resetListHeight}
                />
              )}
              <div className="erp-wo-adjustable-second" hidden={detailCollapsed}>
                {panes[1]}
              </div>
            </div>
          </LayoutTools.Provider>
        </LayoutCollapse.Provider>
      </LayoutOrientation.Provider>
    </section>
  );
};
