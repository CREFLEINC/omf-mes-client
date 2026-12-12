
export interface ListboxRoom {
  triggerTop: number;
  triggerBottom: number;
  listHeight: number;
  gap: number;
  safeTop: number;
  safeBottom: number;
}

export interface ListboxPlacement {
  top: number;
  maxHeight: number | null;
}

export const placeListbox = (room: ListboxRoom): ListboxPlacement => {
  const below = room.safeBottom - room.triggerBottom - room.gap;
  const above = room.triggerTop - room.gap - room.safeTop;

  if (room.listHeight <= below) {
    return { top: room.triggerBottom + room.gap, maxHeight: null };
  }

  if (room.listHeight <= above) {
    return { top: room.triggerTop - room.gap - room.listHeight, maxHeight: null };
  }

  if (below >= above) {
    return { top: room.triggerBottom + room.gap, maxHeight: Math.max(below, 0) };
  }

  return { top: room.safeTop, maxHeight: Math.max(above, 0) };
};

const ADJUSTED = 'safeAreaPlaced';

const safeBounds = (): { top: number; bottom: number } | null => {
  const shell = document.querySelector<HTMLElement>('.mobile-shell');

  if (shell === null) {
    return null;
  }

  const rect = shell.getBoundingClientRect();
  const style = window.getComputedStyle(shell);

  return {
    top: rect.top + (Number.parseFloat(style.paddingTop) || 0),
    bottom: rect.bottom - (Number.parseFloat(style.paddingBottom) || 0),
  };
};

const adjust = (listbox: HTMLElement) => {
  if (listbox.style.visibility !== 'visible' || listbox.dataset[ADJUSTED] !== undefined) {
    return;
  }

  const trigger = document.querySelector<HTMLElement>(`[aria-controls="${listbox.id}"]`);
  const bounds = safeBounds();

  if (trigger === null || bounds === null) {
    return;
  }

  listbox.dataset[ADJUSTED] = '';

  const triggerRect = trigger.getBoundingClientRect();
  const listRect = listbox.getBoundingClientRect();
  const placement = placeListbox({
    triggerTop: triggerRect.top,
    triggerBottom: triggerRect.bottom,
    listHeight: listRect.height,
    gap: Number.parseFloat(window.getComputedStyle(listbox).getPropertyValue('--space-1')) || 0,
    safeTop: bounds.top,
    safeBottom: bounds.bottom,
  });

  const currentTop = Number.parseFloat(listbox.style.top) || 0;
  listbox.style.top = `${currentTop + placement.top - listRect.top}px`;

  if (placement.maxHeight !== null) {
    listbox.style.boxSizing = 'border-box';
    listbox.style.maxHeight = `${placement.maxHeight}px`;
  }
};

export const keepListboxesInSafeArea = (): (() => void) => {
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const target = record.target;

      if (target instanceof HTMLElement && target.matches('[role="listbox"][data-placement-v]')) {
        adjust(target);
      }
    }
  });

  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['style'],
  });

  return () => observer.disconnect();
};
