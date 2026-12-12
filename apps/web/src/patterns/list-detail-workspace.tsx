import { messages } from '@omf-mes/i18n';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { useHubActionsTarget } from './hub-actions';
import { PaneListHead, PaneSplitter, useFitToViewport, usePaneSplit } from './po-board';
import { PaneHeightSplitter, useSplitOrientation } from './split-orientation';

const hubText = messages.common.inspectionHub;

export interface ListDetailWorkspaceProps {
  storageKey: string;
  orientationKey?: string;
  initialRatio?: number;
  toolbar?: ReactNode;
  filter?: { label: string; content: ReactNode };
  list: {
    label: string;
    title: string;
    count?: number;
    content: ReactNode;
    className?: string;
    actions?: ReactNode;
    add?: ReactNode;
  };
  detail: { label: string; content: ReactNode; className?: string; bare?: boolean };
  visible?: boolean;
  actionsTarget?: HTMLElement | null;
}

export const ListDetailWorkspace = ({
  storageKey,
  orientationKey,
  initialRatio = 0.4,
  toolbar,
  filter,
  list,
  detail,
  visible = true,
  actionsTarget,
}: ListDetailWorkspaceProps) => {
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit(`${storageKey}:split`, initialRatio);
  const layout = useSplitOrientation(orientationKey ?? `${storageKey}:split-orientation`);
  const foundHubTarget = useHubActionsTarget();
  const hubTarget = actionsTarget === undefined ? foundHubTarget : actionsTarget;
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const splitEl = splitRef.current;
    if (root === null || splitEl === null || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        splitEl.style.setProperty(
          '--split-top',
          `${String(splitEl.getBoundingClientRect().top)}px`,
        );
      });
    });
    observer.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [splitRef]);
  const collapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    count: list.count,
    detail: split.detail,
    layout: { orientation: layout.orientation, onChange: layout.change },
  };
  const isStacked = layout.orientation === 'column';

  return (
    <div ref={rootRef} className="list-detail-workspace">
      {!visible || toolbar === undefined ? null : hubTarget === null ? (
        <div className="list-detail-toolbar">{toolbar}</div>
      ) : (
        toolbar
      )}

      {filter !== undefined && (
        <section
          ref={aboveRef}
          className="pane po-board-filter list-detail-filter"
          aria-label={filter.label}
        >
          {filter.content}
        </section>
      )}

      <div
        ref={splitRef}
        className={`po-board-split inspection-split list-detail-split${isStacked ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section
          className={`pane list-detail-list${list.className === undefined ? '' : ` ${list.className}`}`}
          aria-label={list.label}
        >
          <PaneListHead title={list.title} collapse={collapse} action={list.add}>
            {list.actions === undefined ? null : (
              <div className="list-detail-list-actions">{list.actions}</div>
            )}
          </PaneListHead>
          {list.content}
        </section>

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={collapse}
        />
        {isStacked && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={collapse}
          />
        )}

        {detail.bare === true ? (
          <div
            className={`list-detail-detail is-bare${detail.className === undefined ? '' : ` ${detail.className}`}`}
            role="region"
            aria-label={detail.label}
          >
            {detail.content}
          </div>
        ) : (
          <section
            className={`pane list-detail-detail${detail.className === undefined ? '' : ` ${detail.className}`}`}
            aria-label={detail.label}
          >
            {detail.content}
          </section>
        )}
      </div>
    </div>
  );
};
