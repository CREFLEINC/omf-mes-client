import { useCallback, useRef, useState, type RefCallback } from 'react';

/**
 * 요소의 안쪽 폭(여백 뺀 값)을 따라 잰다 — 요소가 새로 그려지면 새 요소에 다시 붙는다.
 *
 * 처음 붙을 때 한 번만 거는 `useEffect(…, [])` 는 요소가 바뀌면 옛 요소를 계속 지켜봐 값이 굳었다 — 작업계획의
 * [좌우 배치 | 상하 배치] 단추가 넓은 창에서도 숨은 채로 남았다(사용자 지시 2026-12-02 「안 보이는 문제 수정」). 폭 0(아직
 * 그려지지 않음 · 숨은 탭)은 버려 직전 값을 지킨다. 재지 못하면(시험 환경) 0.
 */
export const useObservedWidth = <T extends HTMLElement>() => {
  const [width, setWidth] = useState(0);
  const element = useRef<T | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback<RefCallback<T>>((node) => {
    observer.current?.disconnect();
    observer.current = null;
    element.current = node;
    if (node === null) return;
    const measure = () => {
      const style = getComputedStyle(node);
      const next =
        node.clientWidth -
        (Number.parseFloat(style.paddingLeft) || 0) -
        (Number.parseFloat(style.paddingRight) || 0);
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(measure);
    observer.current.observe(node);
  }, []);
  return { ref, element, width };
};
