import { useCallback, useEffect, useRef, useState } from 'react';

import { createKeyboardWedgeScanner, type ScannerAdapter } from './scanner';

/**
 * 이 훅이 붙인 스캔 칸 표시. 스캔 칸도 자판을 끈 칸이라 표시가 없으면 숫자판 칸과 갈리지
 * 않고, 한 화면에 스캔 칸이 둘이면 서로 상대 칸의 글자를 빼 간다.
 */
const SCAN_FIELD_MARK = 'data-scan-field';

/** 숫자판 칸이 받는 글자. 이것 말고 다른 글자가 오면 사람이 아니라 스캐너가 넣은 것이다. */
const PAD_CHAR = /^[\d.,]$/;

/**
 * 숫자판 칸에 글자가 이만큼 붙어 오면 한 번에 들어온 것으로 본다. 스캐너는 글자 사이가 수
 * ms 라 넉넉히 덮고, 사람이 하드웨어 자판으로 치는 간격보다는 짧다.
 */
const PAD_RUN_GAP_MS = 100;

/**
 * 숫자판으로만 채우는 칸인가. 운영체제 자판을 끈 칸이라 사람이 글자를 칠 길이 없다 - 이
 * 칸에 키로 들어오는 글자는 스캐너가 넣은 것이다.
 */
const isPadField = (element: Element | null): element is HTMLInputElement =>
  element instanceof HTMLInputElement &&
  element.inputMode === 'none' &&
  !element.hasAttribute(SCAN_FIELD_MARK);

/**
 * React 가 쥔 칸의 값을 바꾼다. value 를 그냥 넣으면 React 가 바뀐 줄 모르고 onChange 를
 * 부르지 않아 화면 상태는 그대로 남는다.
 */
const setFieldValue = (field: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
};

export interface UseScanFieldOptions {
  onScan: (value: string) => void;
  scanner?: ScannerAdapter;
  /**
   * 지금 적용돼 있는 스캔값. 주면 다른 값을 읽었을 때 바로 바꾸지 않고 되묻는다.
   *
   * 스캔 하나가 대상을 정하는 화면에만 준다. 여러 건을 쌓는 화면에서는 재스캔이 정상
   * 동작이라 물어보면 걸리적거린다.
   */
  applied?: string | null;
}

export interface ScanField {
  ref: (node: HTMLInputElement | null) => void;
  /** 스캔 칸으로 포커스를 돌린다. 화면이 움직이면 안 되는 자리는 `{ preventScroll: true }` 를 준다. */
  focus: (options?: FocusOptions) => void;
  /** 손으로 칠 수 있는 상태인가. */
  manual: boolean;
  /** 칸을 손 입력으로 연다. 소프트 키보드가 뜬다. */
  openManual: () => void;
  /** 칸에 적힌 것을 스캔값과 같은 길로 넘긴다. */
  submitManual: () => void;
  /** 되물을 새 스캔값. 물을 것이 없으면 null 이다. */
  pending: string | null;
  /** 지금 대상. 되묻는 창이 훅과 같은 값을 보도록 여기서 함께 낸다. */
  applied: string | null;
  /** 새로 읽은 값으로 바꾼다. */
  acceptPending: () => void;
  /** 앞엣것을 그대로 둔다. */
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

  /*
   * 스캔 한 건을 받는 자리. 이미 정해진 대상이 있고 다른 것을 읽었으면 바로 바꾸지 않는다.
   *
   * 옆 라벨을 스친 것인지 일부러 바꾼 것인지 화면은 모른다. 조용히 바뀌면 작업자는 앞엣것에
   * 적는 줄 알고 다음 단계를 진행하고, 기록은 엉뚱한 대상에 남는다.
   *
   * 같은 값을 다시 댄 것은 바꾸는 것이 아니므로 묻지 않는다.
   */
  const take = useCallback((value: string) => {
    const current = appliedRef.current;

    if (current !== null && current !== undefined && current !== '' && current !== value) {
      setPending(value);
      return;
    }

    onScanRef.current(value);
  }, []);

  /*
   * 넘기는 것은 상태 갱신 함수 밖에서 한다. 앱은 StrictMode 로 돌아 갱신 함수가 두 번
   * 도는데, 그 안에서 넘기면 한 번 받은 것이 두 건으로 나간다.
   */
  const acceptPending = useCallback(() => {
    if (pending !== null) {
      onScanRef.current(pending);
    }
    setPending(null);
  }, [pending]);

  /*
   * 되돌림을 잠시 멈춘다. 손 입력을 끝낼 때 포커스를 한 번 빼야 자판이 내려가는데, 그
   * 순간 handleBlur 가 다시 잡으면 뺀 것이 되지 않는다.
   */
  const restoreSuspended = useRef(false);

  const dismissPending = useCallback(() => {
    setPending(null);
  }, []);

  const focus = useCallback((options?: FocusOptions) => {
    fieldRef.current?.focus(options);
  }, []);

  /*
   * 손으로 칠 때만 소프트 키보드를 연다. 스캔을 기다리는 동안 키보드가 떠 있으면 화면
   * 절반이 덮여 목록도 단추도 가린다.
   */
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
      /*
       * 비웠다는 것을 어댑터에도 알린다. 모르면 다음 스캔의 첫 글자를 지우기로 읽어 세지
       * 않고, 종료 문자가 없는 단말에서 짧은 스캔이 판정 기준에 못 미친다.
       */
      fieldRef.current.dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }),
      );
    }

    setManual(false);

    /*
     * 안드로이드는 이미 올라온 자판을 inputMode 변경만으로 내리지 않는다. 포커스가 빠져야
     * 내려간다. 그대로 두면 손 입력을 끝낸 뒤에도 자판이 남아, 이어서 수량칸을 누르면 앱
     * 숫자판과 겹쳐 화면 아래 절반을 먹는다(실기 2026-09-17).
     *
     * 빼고 곧바로 되돌린다. 되돌림을 한 틱만 멈추지 않으면 handleBlur 가 그 자리에서 다시
     * 잡아 자판이 내려갈 틈이 없다. inputMode 가 none 이면 되돌려도 자판은 올라오지 않는다.
     */
    const field = fieldRef.current;

    if (field === null) {
      setKeyboard(false);
    } else {
      restoreSuspended.current = true;
      field.blur();
      setKeyboard(false);
      /*
       * 다음 틀이 아니라 다음 차례에 되돌린다. 화면이 가려지면 틀이 멎어 잠금이 안 풀리고,
       * 그동안 blur 처리가 전부 물러서 스캔 칸이 포커스를 되찾지 못한다.
       */
      window.setTimeout(() => {
        restoreSuspended.current = false;

        /*
         * 사람이 글자를 넣는 자리로 옮겨 갔으면 그대로 둔다. 빼앗아 오면 수량을 치려고 누른
         * 사람의 글자가 스캔 칸으로 가 사라진다.
         *
         * 단추가 쥐고 있으면 되돌린다 - 넘기기 단추를 누른 직후가 그렇고, 그대로 두면 이어서
         * 읽는 스캔이 단추로 가 사라진다.
         */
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

  /*
   * 포커스가 갈 곳 없이 빠지면 스캐너가 밀어 넣는 입력이 유실되므로 되돌린다.
   * 다른 컨트롤로 옮겨 간 포커스는 그대로 둔다.
   */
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

  /*
   * 화면이 다시 보이면 포커스를 되찾는다.
   *
   * 잠금은 웹뷰를 가리고 그동안 칸은 포커스를 잃는다. 가려진 채로 되돌리면 보이지도 않는
   * 화면에 소프트 키보드가 서므로 handleBlur 는 그때 물러선다 - 그 판단은 맞다. 다만 다시
   * 보일 때 되찾는 자리가 없으면 스캐너가 밀어 넣는 입력이 갈 곳을 잃는다. 현장에서는
   * 잠금을 풀면 스캔이 되지 않는 것으로 나타났고, 화면을 늘 켜 두면 증상이 사라졌다.
   *
   * 손으로 치는 중이면 가져오지 않는다 - 치던 자리에서 포커스를 뺏는 것이 된다.
   */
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

  /*
   * 포커스가 칸에 없어도 스캔을 받는다.
   *
   * 스캐너는 키보드처럼 글자를 밀어 넣으므로 포커스가 있는 곳으로 간다. 작업자가 단추를
   * 한 번 누르면 포커스가 그리로 옮겨 가고, 그 뒤 스캔한 글자는 단추로 가 사라진다 -
   * 화면에는 아무 일도 일어나지 않아 스캐너가 고장 난 것으로 읽힌다.
   *
   * 첫 글자가 올 때 칸으로 포커스를 되돌리고 그 글자를 칸에 넣는다. 두 번째부터는 칸이
   * 포커스를 쥐고 있으므로 여기를 거치지 않고, 판정도 종전 경로 그대로 돈다.
   *
   * 사람이 치고 있는 칸에서는 가져오지 않는다. 비고를 치는 중에 글자를 빼앗으면 적은 값이
   * 어디에도 남지 않는다 - 스캔을 놓치는 것보다 나쁘다.
   *
   * 숫자판 칸(자판을 끈 수량 칸)은 다르다. 수량을 넣고 나면 포커스가 그 칸에 남는데, 그대로
   * 다음 LOT 을 스캔하면 LOT 번호가 수량 칸에 들어가 스캔은 사라지고 수량은 망가진다(현장
   * 요청 2026-12-10 · 자재출고 피킹). 숫자판 칸이 받지 못하는 글자가 오면 스캐너로 보고, 바로
   * 앞에 붙어 들어온 숫자까지 거둬 스캔 칸으로 옮긴다 - 품목코드가 숫자로 시작하는 LOT 은
   * 앞 숫자가 수량 칸에 먼저 들어가 있다.
   */
  const padRun = useRef<{
    field: HTMLInputElement;
    /** 이번에 붙어 든 글자가 들어가기 전 칸의 값. */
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

      /* 글자 하나로 오는 키만 옮긴다. Tab·Escape 같은 것은 제자리에 둔다. */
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
      } else if (
        /* 사람이 글자를 넣고 있는 자리는 건드리지 않는다. */
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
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
      fieldRef.current = node;

      if (node === null) {
        return;
      }

      /*
       * 이 칸은 스캐너가 밀어 넣는 자리다. 포커스를 잡고 있어야 입력을 받지만, 그 포커스에
       * 소프트 키보드가 딸려 오면 화면 절반이 덮여 목록도 버튼도 가린다. 손으로 넣는 길은
       * 화면마다 따로 둔다.
       */
      node.inputMode = 'none';
      node.setAttribute(SCAN_FIELD_MARK, '');
      node.addEventListener('blur', handleBlur);
      detachRef.current =
        adapterRef.current?.attach(node, (value) => {
          /* 스캔이 들어오면 손으로 치던 것은 접는다. 실물을 읽은 값이 이긴다. */
          setManual(false);
          node.inputMode = 'none';
          take(value);
        }) ?? null;
      node.focus();
    },
    [handleBlur, take],
  );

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
