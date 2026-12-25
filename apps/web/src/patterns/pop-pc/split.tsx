import {
  Children,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';

import { puCx } from '../pop-uniform';
import { clampRatio, parseRatio } from './split-ratio';

const readRatio = (key: string): number | null => {
  try {
    return parseRatio(window.localStorage.getItem(key));
  } catch {
    return null;
  }
};

const saveRatio = (key: string, ratio: number | null): void => {
  try {
    if (ratio === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, String(ratio));
  } catch {}
};

const tracksOf = (ratio: number): string =>
  `minmax(0, ${String(ratio)}fr) minmax(0, ${String(1 - ratio)}fr)`;

interface PcSplitProps {
  axis: 'x' | 'y';
  name: string;
  className?: string;
  children: ReactNode;
  onClickCapture?: () => void;
}

const Split = ({ axis, name, className, children, onClickCapture }: PcSplitProps) => {
  const storageKey = `omf-mes:pop-pc:split:${name}`;
  const boxRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(() => readRatio(storageKey));
  const [isDragging, setDragging] = useState(false);
  const [first, second] = Children.toArray(children);
  const isX = axis === 'x';

  const startDrag = (event: PointerEvent<HTMLElement>): void => {
    const box = boxRef.current;
    const pane = box?.firstElementChild;
    if (event.button !== 0 || box === null || pane == null) return;
    event.preventDefault();
    const boxRect = box.getBoundingClientRect();
    const paneRect = pane.getBoundingClientRect();
    const gripRect = event.currentTarget.getBoundingClientRect();
    const total = isX ? boxRect.width - gripRect.width : boxRect.height - gripRect.height;
    const from = isX ? paneRect.width : paneRect.height;
    const startAt = isX ? event.clientX : event.clientY;
    const bodyClass = isX ? 'psi-resizing' : 'psi-resizing-y';
    let next: number | null = null;

    const move = (moved: globalThis.PointerEvent): void => {
      const by = (isX ? moved.clientX : moved.clientY) - startAt;
      if (next === null && by === 0) return;
      next = clampRatio(from + by, total, axis);
      setRatio(next);
    };
    const end = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.body.classList.remove(bodyClass);
      setDragging(false);
      if (next !== null) saveRatio(storageKey, next);
    };

    setDragging(true);
    document.body.classList.add(bodyClass);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const style: CSSProperties | undefined =
    ratio === null
      ? undefined
      : isX
        ? { gridTemplateColumns: tracksOf(ratio) }
        : { gridTemplateRows: tracksOf(ratio) };

  return (
    <div
      ref={boxRef}
      className={puCx(isX ? 'psi-cols' : 'psi-rows', className)}
      style={style}
      onClickCapture={onClickCapture}
    >
      {first}
      <div
        className={puCx('psi-split-grip', isDragging && 'is-dragging')}
        aria-hidden="true"
        onPointerDown={startDrag}
        onDoubleClick={() => {
          setRatio(null);
          saveRatio(storageKey, null);
        }}
      />
      {second}
    </div>
  );
};

export const PcSplit = (props: PcSplitProps) => <Split key={props.name} {...props} />;
