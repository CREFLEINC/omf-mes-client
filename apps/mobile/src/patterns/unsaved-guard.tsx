import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useBackStep } from './back-step';
import { ConfirmDialog } from './confirm-dialog';

const t = messages.taskFlow.discard;

/*
 * 저장하지 않은 스캔 · 입력을 든 화면이 올려 두는 물음. 셸의 홈 단추 · 사번 칩 · 전송 현황처럼 화면을
 * 떠나는 길은 여기를 거친다 - 화면 안 상태는 떠나는 순간 사라지고 되살릴 곳이 없다.
 */
let ask: ((leave: () => void) => void) | null = null;

/** 저장하지 않은 것을 든 화면이 지금 있는가. 링크가 이동을 멈추고 물을지 정한다. */
export const hasUnsavedWork = (): boolean => ask !== null;

/**
 * 화면을 떠난다. 저장하지 않은 것이 있으면 먼저 묻고, 「지우기」를 눌러야 떠난다.
 */
export const leaveWith = (leave: () => void): void => {
  if (ask === null) {
    leave();
    return;
  }

  ask(leave);
};

export interface UnsavedGuardOptions {
  /**
   * 뒤로가기도 이 물음으로 받을지(기본 참). 숫자판처럼 더 안쪽 단계가 열려 있는 동안은 거짓으로 둬
   * 그 단계가 먼저 닫히게 한다.
   */
  back?: boolean;
}

/**
 * 저장하지 않은 스캔 · 입력이 있는 동안, 지우기 전에 한 번 묻는다.
 *
 * 뒤로가기(단말 키 · 앱바 ←)는 묻고 나서 `onDiscard` 로 화면 안의 것을 비운다. 홈 · 사번 칩처럼 화면을
 * 떠나는 길은 묻고 나서 그대로 떠난다. 돌려주는 창을 화면에 그려 둔다.
 */
export const useUnsavedGuard = (
  dirty: boolean,
  onDiscard: () => void,
  { back = true }: UnsavedGuardOptions = {},
): ReactNode => {
  /* null 이면 닫힘. `leave` 가 있으면 떠나려던 길이고, 없으면 뒤로가기다. */
  const [asking, setAsking] = useState<{ leave: (() => void) | null } | null>(null);
  const discard = useRef(onDiscard);
  discard.current = onDiscard;

  /* 창이 떠 있는 동안에도 걸어 둔다 - 닫힐 때 다시 걸면 그사이 열린 안쪽 단계보다 앞에 놓인다. */
  useBackStep(dirty && back, () => {
    setAsking({ leave: null });
  });
  /* 묻는 창이 떠 있을 때 한 번 더 누르면 창을 닫는다 - 앱 종료 확인과 같다. */
  useBackStep(asking !== null, () => {
    setAsking(null);
  });

  useEffect(() => {
    if (!dirty) {
      return;
    }

    const mine = (leave: () => void) => {
      setAsking({ leave });
    };

    ask = mine;

    return () => {
      if (ask === mine) {
        ask = null;
      }
    };
  }, [dirty]);

  /* 저장되거나 비워져 지킬 것이 없어지면 떠 있던 물음도 거둔다. */
  useEffect(() => {
    if (!dirty) {
      setAsking(null);
    }
  }, [dirty]);

  return (
    <ConfirmDialog
      open={asking !== null}
      title={t.title}
      cancelLabel={t.cancel}
      proceedLabel={t.proceed}
      onCancel={() => {
        setAsking(null);
      }}
      onProceed={() => {
        const leave = asking?.leave ?? null;

        setAsking(null);

        if (leave === null) {
          discard.current();
        } else {
          leave();
        }
      }}
    >
      {t.body}
    </ConfirmDialog>
  );
};
