import { useLayoutEffect, useRef } from 'react';

import { Words } from './words';

/** 낱말 조각이 놓인 줄 수 — 조각마다 윗변이 다르면 다른 줄이다. */
const linesOf = (box: HTMLElement): number =>
  new Set([...box.querySelectorAll<HTMLElement>('.word-chunk')].map((word) => word.offsetTop)).size;

/** 한 줄 칸(nowrap)이 넘치는가. */
const overflows = (box: HTMLElement): boolean => box.scrollWidth > box.clientWidth;

/**
 * 품목명 — `lines` 줄을 넘으면 글자를 1px 씩 줄여 맞춘다(사용자 지시 2026-11-20). 폭이 바뀌면(기기를 돌리면) 다시 잰다.
 * - 두 줄(방금 찍은 칸): `min` 까지 줄여도 넘치면 그 크기로 세 줄이 된다 - 자르지 않는다.
 * - 한 줄(표의 행): 「줄여서라도 한 줄로」 - `min` 까지 줄여도 넘칠 때만 CSS 말줄임이 끝을 줄인다. 전체 이름은 품목 시트에 있다.
 * - `whole`: 끝을 자르지 않는다(사용자 지시 2026-11-20 「줄여서라도 전체 다 표시」) - `min` 에서도 넘치면 말줄임 대신 다음 줄로.
 * - `plain`: 낱말 조각으로 가르지 않고 글자 그대로 그린다 - 위치 코드 · LOT 번호처럼 실물 라벨과 한 자씩 대조하는 값.
 */
export const FitName = ({
  text,
  min,
  lines = 2,
  whole = false,
  plain = false,
  className,
}: {
  text: string;
  min: number;
  lines?: 1 | 2;
  whole?: boolean;
  plain?: boolean;
  className?: string;
}) => {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const box = ref.current;

    if (box === null) return;

    const fit = () => {
      box.style.fontSize = '';
      box.style.whiteSpace = '';
      let size = parseFloat(getComputedStyle(box).fontSize);

      const tooLong = () => (lines === 1 ? overflows(box) : linesOf(box) > 2);

      while (tooLong() && size > min) {
        size -= 1;
        box.style.fontSize = `${String(size)}px`;
      }

      if (whole && lines === 1 && overflows(box)) {
        box.style.whiteSpace = 'normal';
      }
    };

    fit();

    if (typeof ResizeObserver === 'undefined' || box.parentElement === null) return;

    let width = box.parentElement.clientWidth;
    const observer = new ResizeObserver(([entry]) => {
      if (entry === undefined || entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      fit();
    });
    observer.observe(box.parentElement);

    return () => {
      observer.disconnect();
    };
  }, [text, min, lines, whole]);

  return (
    <span ref={ref} className={className}>
      {plain ? text : <Words text={text} />}
    </span>
  );
};
