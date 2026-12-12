import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, useSyncExternalStore, type CSSProperties } from 'react';

import { HubActions, useHubActionsTarget } from './hub-actions';
import type { PaneCollapse } from './po-board';
import { Segmented } from './segmented';

const t = messages.common.inspectionHub;

export const QUALITY_STANDARD_ORIENTATION_KEY = 'omf-mes:quality-standard-hub:split-orientation';

export type SplitOrientation = 'row' | 'column';

export const useSplitOrientation = (
  storageKey: string,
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
    }
  };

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
    }
  };
  const resetListHeight = (): void => {
    setListHeight(null);
    try {
      window.localStorage.removeItem(heightKey);
    } catch {
    }
  };
  const style = (
    listHeight === null ? {} : { '--stacked-list-height': `${String(listHeight)}px` }
  ) as CSSProperties;

  const fits = useSideBySideFits();
  const effective: SplitOrientation = fits ? orientation : 'column';

  return {
    orientation: effective,
    change,
    listHeight,
    changeListHeight,
    resetListHeight,
    style,
    control: { orientation: effective, onChange: change },
  };
};

const LIST_MIN = 140;
const HEIGHT_STEP = 24;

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
  onReset?: () => void;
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
        onPointerDown={(event) => event.stopPropagation()}
        onClick={collapse.onToggle}
      >
        <Icon name={collapse.collapsed ? 'top_panel_open' : 'top_panel_close'} size={18} />
      </button>
    )}
  </div>
);

const SIDE_BY_SIDE_QUERY = '(min-width: 1440px)';

const wideQuery = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function' ? (window.matchMedia(SIDE_BY_SIDE_QUERY) ?? null) : null;

const subscribeWide = (onChange: () => void): (() => void) => {
  const media = wideQuery();
  if (media === null || typeof media.addEventListener !== 'function') return () => undefined;
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

export const useSideBySideFits = (): boolean =>
  useSyncExternalStore(
    subscribeWide,
    () => wideQuery()?.matches ?? true,
    () => true,
  );

const OPTIONS: readonly { value: SplitOrientation; icon: string; label: string }[] = [
  { value: 'row', icon: 'view_column_2', label: t.layoutSide },
  { value: 'column', icon: 'view_agenda', label: t.layoutStack },
];

export const SplitOrientationToggle = ({
  orientation,
  onChange,
  inline = false,
  target: targetOverride,
  iconOnly = false,
}: {
  iconOnly?: boolean;
  orientation: SplitOrientation;
  onChange: (next: SplitOrientation) => void;
  inline?: boolean;
  target?: HTMLElement | null;
}) => {
  const foundTarget = useHubActionsTarget();
  const target = targetOverride === undefined ? foundTarget : targetOverride;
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
