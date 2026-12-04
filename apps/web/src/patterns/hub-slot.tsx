import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { HUB_ACTIONS_ID } from './hub-actions';

const findTarget = (): HTMLElement | null =>
  typeof document === 'undefined' ? null : document.getElementById(HUB_ACTIONS_ID);

export interface HubSlotProps {
  /** 묶음 상자의 클래스 — 탭 막대 오른쪽에 놓여도, 제자리에 놓여도 같은 상자다. */
  className: string;
  children: ReactNode;
}

/**
 * 탭 막대 오른쪽 자리(`hub-actions`)에 놓는 묶음 — 보기 전환 · 기준일처럼 조회 조건과 따로 노는 것을 탭 줄에 올려 줄 하나를
 * 아낀다(입고 관리 탭의 「⋯ · 적치 대기」 자리와 같다). 탭 막대가 없으면(탭 묶음 밖 · 화면만 그린 시험) 제자리에 그린다.
 *
 * 그리는 순간 자리를 찾는다 — 탭을 옮겨 다닐 때는 막대가 이미 있어 첫 그림부터 막대에 놓인다(제자리에 한 번 그렸다가
 * 옮겨 가며 줄이 깜빡이지 않게). 앱을 처음 열 때처럼 막대가 아직 없으면 다 그린 뒤 다시 찾는다.
 */
export const HubSlot = ({ className, children }: HubSlotProps) => {
  const [target, setTarget] = useState<HTMLElement | null>(findTarget);

  useEffect(() => {
    setTarget(findTarget());
  }, []);

  const box = <div className={className}>{children}</div>;

  return target === null ? box : createPortal(box, target);
};
