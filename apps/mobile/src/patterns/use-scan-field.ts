import { useCallback, useEffect, useRef, useState } from 'react';

import { createKeyboardWedgeScanner, type ScannerAdapter } from './scanner';

const SCAN_FIELD_MARK = 'data-scan-field';

const PAD_CHAR = /^[\d.,]$/;

const PAD_RUN_GAP_MS = 100;

const isPadField = (element: Element | null): element is HTMLInputElement =>
  element instanceof HTMLInputElement &&
  element.inputMode === 'none' &&
  !element.hasAttribute(SCAN_FIELD_MARK);

const OPEN_OVERLAY = 'dialog[open], [aria-modal="true"], [role="listbox"], [role="menu"]';

const RECLAIM_CHECK_MS = 500;

let latestScanField: HTMLInputElement | null = null;

const isTypingElement = (element: Element | null): boolean =>
  element instanceof HTMLInputElement ||
  element instanceof HTMLTextAreaElement ||
  element instanceof HTMLSelectElement ||
  (element instanceof HTMLElement && element.isContentEditable);

const shouldReclaim = (field: HTMLInputElement): boolean => {
  if (document.hidden || !field.isConnected || field.inputMode !== 'none') {
    return false;
  }

  if (latestScanField !== null && latestScanField !== field && latestScanField.isConnected) {
    return false;
  }

  const active = document.activeElement;

  if (active === field || isTypingElement(active)) {
    return false;
  }

  if (active instanceof HTMLElement && active.getAttribute('aria-expanded') === 'true') {
    return false;
  }

  return !Array.from(document.querySelectorAll(OPEN_OVERLAY)).some(
    (overlay) => !overlay.contains(field),
  );
};

const setFieldValue = (field: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
};

export interface UseScanFieldOptions {
  onScan: (value: string) => void;
  scanner?: ScannerAdapter;
  applied?: string | null;
}

export interface ScanField {
  ref: (node: HTMLInputElement | null) => void;
  focus: (options?: FocusOptions) => void;
  manual: boolean;
  openManual: () => void;
  submitManual: () => void;
  pending: string | null;
  applied: string | null;
  acceptPending: () => void;
  dismissPending: () => void;
}

export const useScanField = ({ onScan, scanner, applied }: UseScanFieldOptions): ScanField => {
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const [manual, setManual] = useState(false);
  const detachRef = useRef<(() => void) | null>(null);
  const onScanRef = useRef(onScan);
  const adapterRef = useRef<ScannerAdapter | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const appliedRef = useRef<string | null | undefined>(applied);

  adapterRef.current ??= scanner ?? createKeyboardWedgeScanner();

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    appliedRef.current = applied;
  }, [applied]);

  const take = useCallback((value: string) => {
    const current = appliedRef.current;

    if (current !== null && current !== undefined && current !== '' && current !== value) {
      setPending(value);
      return;
    }

    onScanRef.current(value);
  }, []);

  const acceptPending = useCallback(() => {
    if (pending !== null) {
      onScanRef.current(pending);
    }
    setPending(null);
  }, [pending]);

  const restoreSuspended = useRef(false);

  const dismissPending = useCallback(() => {
    setPending(null);
  }, []);

  const focus = useCallback((options?: FocusOptions) => {
    fieldRef.current?.focus(options);
  }, []);

  const setKeyboard = useCallback((on: boolean) => {
    if (fieldRef.current !== null) {
      fieldRef.current.inputMode = on ? 'text' : 'none';
    }
  }, []);

  const openManual = useCallback(() => {
    setManual(true);
    setKeyboard(true);
    fieldRef.current?.focus();
  }, [setKeyboard]);

  const submitManual = useCallback(() => {
    const value = fieldRef.current?.value.trim() ?? '';

    if (fieldRef.current !== null) {
      fieldRef.current.value = '';
      fieldRef.current.dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }),
      );
    }

    setManual(false);

    const field = fieldRef.current;

    if (field === null) {
      setKeyboard(false);
    } else {
      restoreSuspended.current = true;
      field.blur();
      setKeyboard(false);
      window.setTimeout(() => {
        restoreSuspended.current = false;

        const active = document.activeElement;
        const typing =
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          active instanceof HTMLSelectElement ||
          (active instanceof HTMLElement && active.isContentEditable);

        if (!typing && active !== field) {
          field.focus();
        }
      }, 0);
    }

    if (value !== '') {
      take(value);
    }
  }, [setKeyboard, take]);

  const markLatest = useCallback((event: FocusEvent) => {
    if (event.currentTarget instanceof HTMLInputElement) {
      latestScanField = event.currentTarget;
    }
  }, []);

  const handleBlur = useCallback((event: FocusEvent) => {
    if (document.hidden || event.relatedTarget !== null || restoreSuspended.current) {
      return;
    }
    queueMicrotask(() => {
      if (document.activeElement !== fieldRef.current) {
        fieldRef.current?.focus();
      }
    });
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (document.hidden || manual) {
        return;
      }
      if (document.activeElement !== fieldRef.current) {
        fieldRef.current?.focus();
      }
    };

    document.addEventListener('visibilitychange', onVisible);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [manual]);

  const padRun = useRef<{
    field: HTMLInputElement;
    before: string;
    typed: string;
    at: number;
  } | null>(null);

  useEffect(() => {
    const onDocumentKey = (event: KeyboardEvent) => {
      const field = fieldRef.current;

      if (field === null || manual || event.defaultPrevented) {
        return;
      }

      const active = document.activeElement;

      if (active === field) {
        return;
      }

      if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      let carried = '';

      if (isPadField(active)) {
        const now = performance.now();
        const run = padRun.current;
        const going = run !== null && run.field === active && now - run.at <= PAD_RUN_GAP_MS;

        if (PAD_CHAR.test(event.key)) {
          padRun.current = going
            ? { ...run, typed: run.typed + event.key, at: now }
            : { field: active, before: active.value, typed: event.key, at: now };
          return;
        }

        padRun.current = null;

        if (going) {
          carried = run.typed;
          setFieldValue(active, run.before);
        }
      } else if (isTypingElement(active)) {
        return;
      }

      event.preventDefault();
      field.focus();
      field.value += carried + event.key;
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    };

    document.addEventListener('keydown', onDocumentKey, true);

    return () => {
      document.removeEventListener('keydown', onDocumentKey, true);
    };
  }, [manual]);

  const ref = useCallback(
    (node: HTMLInputElement | null) => {
      detachRef.current?.();
      detachRef.current = null;
      fieldRef.current?.removeEventListener('blur', handleBlur);
      fieldRef.current?.removeEventListener('focus', markLatest);
      if (latestScanField === fieldRef.current) {
        latestScanField = null;
      }
      fieldRef.current = node;

      if (node === null) {
        return;
      }

      node.inputMode = 'none';
      node.setAttribute(SCAN_FIELD_MARK, '');
      node.addEventListener('blur', handleBlur);
      node.addEventListener('focus', markLatest);
      latestScanField = node;
      detachRef.current =
        adapterRef.current?.attach(node, (value) => {
          setManual(false);
          node.inputMode = 'none';
          take(value);
        }) ?? null;
      node.focus();
    },
    [handleBlur, markLatest, take],
  );

  useEffect(() => {
    if (manual) {
      return;
    }

    const reclaim = () => {
      const field = fieldRef.current;

      if (field !== null && !restoreSuspended.current && shouldReclaim(field)) {
        field.focus({ preventScroll: true });
      }
    };
    const reclaimAfterTap = () => {
      window.setTimeout(reclaim, 0);
    };
    const reclaimWhenDropped = (event: FocusEvent) => {
      if (event.relatedTarget === null) {
        window.setTimeout(reclaim, 0);
      }
    };
    const reclaimWhenNowhere = () => {
      const active = document.activeElement;

      if (active === null || active === document.body) {
        reclaim();
      }
    };

    document.addEventListener('click', reclaimAfterTap);
    document.addEventListener('focusout', reclaimWhenDropped, true);
    const watch = window.setInterval(reclaimWhenNowhere, RECLAIM_CHECK_MS);

    return () => {
      document.removeEventListener('click', reclaimAfterTap);
      document.removeEventListener('focusout', reclaimWhenDropped, true);
      window.clearInterval(watch);
    };
  }, [manual]);

  useEffect(() => {
    return () => {
      detachRef.current?.();
      fieldRef.current?.removeEventListener('blur', handleBlur);
    };
  }, [handleBlur]);

  return {
    ref,
    focus,
    manual,
    openManual,
    submitManual,
    pending,
    applied: applied ?? null,
    acceptPending,
    dismissPending,
  };
};
