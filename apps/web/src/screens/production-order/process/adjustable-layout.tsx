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
const LayoutCollapse = createContext<PaneCollapse | null>(null);
export const useAdjustableCollapse = () => useContext(LayoutCollapse);
const LayoutTools = createContext<ReactNode>(null);
export const useAdjustableLayoutTools = () => useContext(LayoutTools);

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
  useLayoutEffect(() => {
    const next = toolsTargetId ? document.getElementById(toolsTargetId) : null;
    setToolsTarget((current) => (current === next ? current : next));
  });
  const split = usePaneSplit(`${storageKey}:ratio`, ratio);
  const height = useSplitOrientation(`${storageKey}:height`);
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
      <Segmented
        label={`${label} 배치`}
        iconOnly
        options={[
          { value: 'side', label: '좌우', icon: 'view_column_2' },
          { value: 'stack', label: '상하', icon: 'view_agenda' },
        ]}
        value={layout}
        onChange={(next: PaneLayout) => {
          setLayout(next);
          try {
            localStorage.setItem(storageKey, next);
          } catch {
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
