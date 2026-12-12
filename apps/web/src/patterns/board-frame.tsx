import { messages } from '@omf-mes/i18n';
import { useEffect, type ReactNode } from 'react';

import { PaneListHead, PaneSplitter, useFitToViewport, usePaneSplit } from './po-board';
import { PaneHeightSplitter, useSplitOrientation } from './split-orientation';

export interface BoardFramePane {
  label: string;
  content: ReactNode;
}

interface BoardFrameBase {
  above?: BoardFramePane;
  list: BoardFramePane & {
    count?: number;
    action?: ReactNode;
    extra?: ReactNode;
  };
}

interface BoardFrameSplit extends BoardFrameBase {
  splitKey: string;
  initialRatio?: number;
  detail: BoardFramePane & {
    scroll?: boolean;
    openKey?: string | null;
  };
  splitter: { label: string; collapseLabel: string; expandLabel: string };
}

interface BoardFrameSingle extends BoardFrameBase {
  splitKey?: undefined;
  initialRatio?: undefined;
  detail?: undefined;
  splitter?: undefined;
}

export type BoardFrameProps = BoardFrameSplit | BoardFrameSingle;

export const BoardFrame = ({
  splitKey,
  initialRatio,
  above,
  list,
  detail,
  splitter,
}: BoardFrameProps) => {
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit(splitKey ?? 'omf-mes:board-frame:single', initialRatio);
  const isSingle = detail === undefined || splitter === undefined;
  const layout = useSplitOrientation(`${splitKey ?? 'omf-mes:board-frame:single'}-orientation`);
  const isStacked = layout.orientation === 'column';
  const openKey = detail?.openKey ?? null;
  const { detailCollapsed, toggleDetailCollapsed } = split;
  useEffect(() => {
    if (openKey !== null && detailCollapsed) toggleDetailCollapsed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);
  const collapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: splitter?.collapseLabel ?? '',
    expandLabel: splitter?.expandLabel ?? '',
    count: list.count,
    detail: split.detail,
    layout: { orientation: layout.orientation, onChange: layout.change },
  };

  return (
    <>
      {above !== undefined && (
        <section ref={aboveRef} className="board-frame-above" aria-label={above.label}>
          {above.content}
        </section>
      )}

      {isSingle ? (
        <div ref={splitRef} className="po-board-split board-frame board-frame-single">
          <section className="pane po-board-pane" aria-label={list.label}>
            {list.content}
          </section>
        </div>
      ) : (
        <div
          ref={splitRef}
          className={`po-board-split board-frame board-frame-split${isStacked ? ' is-stacked' : ''}`}
          style={{ ...split.style, ...layout.style }}
          data-left-collapsed={split.collapsed ? 'true' : undefined}
        >
          <section className="pane po-board-pane" aria-label={list.label}>
            <PaneListHead title={list.label} collapse={collapse} action={list.action}>
              {list.extra}
            </PaneListHead>
            {list.content}
          </section>

          <PaneSplitter
            label={splitter.label}
            ratio={split.ratio}
            onChange={split.commit}
            onReset={split.reset}
            collapse={collapse}
          />
          {isStacked && (
            <PaneHeightSplitter
              label={messages.common.inspectionHub.heightSplitter}
              height={layout.listHeight}
              onChange={layout.changeListHeight}
              onReset={layout.resetListHeight}
              collapse={collapse}
            />
          )}

          <section
            className={
              detail.scroll === false ? 'pane po-board-pane' : 'pane po-board-pane po-board-scroll'
            }
            aria-label={detail.label}
          >
            {detail.content}
          </section>
        </div>
      )}
    </>
  );
};
