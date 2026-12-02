import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, type ReactNode } from 'react';
import { useBlocker } from 'react-router';

/* 관리웹의 저장 안 한 변경 창은 한 모양이다(#378 · 사용자 관리 창과 같은 문구 · `messages.common.unsavedLeave`). */
const t = messages.common.unsavedLeave;

export interface DiscardDialogProps {
  /** 무엇이 사라지는지. 편집 중인 대상에 따라 화면이 고른다 */
  body?: ReactNode;
  /** 제목 — 주지 않으면 공통 「저장되지 않은 변경 사항」 */
  title?: string;
  /** 오른쪽 위 닫기(×) — 주지 않으면 두지 않는다(#378) */
  showCloseButton?: boolean;
  /** 단추 글 · 창 크기 — 주지 않으면 공통 창 그대로(#378). */
  stayLabel?: string;
  leaveLabel?: string;
  size?: 'sm' | 'md';
  onStay: () => void;
  onLeave: () => void;
}

/** 저장하지 않은 편집을 두고 떠날 때의 확인. */
export const DiscardDialog = ({
  body = t.body,
  title = t.title,
  showCloseButton = false,
  stayLabel = t.keep,
  leaveLabel = t.confirm,
  size = 'sm',
  onStay,
  onLeave,
}: DiscardDialogProps) => (
  <Dialog
    className="dialog-icon-undo"
    open
    title={title}
    size={size}
    showCloseButton={showCloseButton}
    onClose={onStay}
    footer={
      <>
        <Button variant="outlined" onClick={onStay}>
          {stayLabel}
        </Button>
        <Button onClick={onLeave}>{leaveLabel}</Button>
      </>
    }
  >
    {typeof body === 'string' ? <p className="dialog-text">{body}</p> : body}
  </Dialog>
);

export interface LeaveGuardProps {
  when: boolean;
  /**
   * 같은 화면 안에서도 바뀌면 편집 대상이 바뀌는 질의 이름(예: 품목·Rev). 「뒤로」로 그 값만 바뀌어도
   * 편집이 사라지므로 막는다.
   */
  watchedParams?: readonly string[];
  /** 화면이 이미 물어 확인받은 이동 — 이번 한 번은 막지 않는다. 이동이 끝나면 화면이 되돌린다. */
  bypassRef?: { current: boolean };
  discardBody?: ReactNode;
  discardTitle?: string;
  showCloseButton?: boolean;
  stayLabel?: string;
  leaveLabel?: string;
  size?: 'sm' | 'md';
}

/**
 * 저장하지 않은 변경이 있는 동안 다른 화면으로 가거나 편집 대상(질의)이 바뀌는 이동(메뉴·뒤로가기)을
 * 확인하고, 새로 고침·탭 닫기는 브라우저 확인으로 막는다. 데이터 라우터 안에서만 쓴다.
 */
export const LeaveGuard = ({
  when,
  watchedParams = [],
  bypassRef,
  discardBody,
  discardTitle,
  showCloseButton,
  stayLabel,
  leaveLabel,
  size,
}: LeaveGuardProps) => {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!when || bypassRef?.current === true) return false;
    if (currentLocation.pathname !== nextLocation.pathname) return true;
    const current = new URLSearchParams(currentLocation.search);
    const next = new URLSearchParams(nextLocation.search);
    return watchedParams.some((name) => current.get(name) !== next.get(name));
  });
  useEffect(() => {
    if (!when) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);
  if (blocker.state !== 'blocked') return null;
  return (
    <DiscardDialog
      body={discardBody}
      title={discardTitle}
      showCloseButton={showCloseButton}
      stayLabel={stayLabel}
      leaveLabel={leaveLabel}
      size={size}
      onStay={() => blocker.reset()}
      onLeave={() => blocker.proceed()}
    />
  );
};
