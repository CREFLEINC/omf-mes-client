import { messages } from '@omf-mes/i18n';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';

import { formatFigure } from './types';
import { NoRecords, Panel } from './viz';
import type { NamedQty } from './viz-math';

const t = messages.dashboard.quality;
const v = messages.dashboard.viz;

export interface DonutSlice extends NamedQty {
  share: number;
  shareLabel: number;
  merged: number;
}

export const OTHER_SLICE_KEY = 'other';

export const toDonutSlices = (
  entries: readonly NamedQty[],
  shown: number,
  remainder = 0,
): DonutSlice[] => {
  const extra = Math.max(0, remainder);
  const total = entries.reduce((sum, entry) => sum + Math.max(0, entry.value), 0) + extra;
  const shareOf = (value: number): number => (total === 0 ? 0 : (Math.max(0, value) / total) * 100);
  const sorted = [...entries].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, Math.max(0, shown));
  const rest = sorted.slice(head.length);
  const slices: DonutSlice[] = head.map((entry) => ({
    ...entry,
    share: shareOf(entry.value),
    shareLabel: 0,
    merged: 0,
  }));

  if (rest.length > 0 || extra > 0) {
    const value = rest.reduce((sum, entry) => sum + Math.max(0, entry.value), 0) + extra;
    slices.push({
      key: OTHER_SLICE_KEY,
      label: extra > 0 ? t.otherRest : t.otherTypes(formatFigure(rest.length)),
      value,
      share: shareOf(value),
      shareLabel: 0,
      merged: Math.max(1, rest.length),
    });
  }

  const labels = roundShares(slices.map((slice) => slice.share));
  return slices.map((slice, index) => ({ ...slice, shareLabel: labels[index] ?? 0 }));
};

export const roundShares = (shares: readonly number[]): number[] => {
  const total = shares.reduce((sum, share) => sum + share, 0);
  if (total <= 0) return shares.map(() => 0);
  const floors = shares.map((share) => Math.floor(share));
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = shares
    .map((share, index) => ({ index, remainder: share - Math.floor(share) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    floors[index] = (floors[index] ?? 0) + 1;
    left -= 1;
  }
  return floors;
};

const PALETTE_SIZE = 7;
const toneOf = (slice: DonutSlice, index: number): string => {
  if (slice.merged > 0) return 'dash-donut-other';
  if (index === 0) return 'dash-donut-1';
  return `dash-donut-${String(((index - 1) % (PALETTE_SIZE - 1)) + 2)}`;
};

const formatShare = (slice: DonutSlice): string => `${String(slice.shareLabel)}%`;

const SIZE = 160;
const CENTER = SIZE / 2;
const OUTER = 78;
const INNER = 46;
const LABEL_R = (OUTER + INNER) / 2;

const pointAt = (radius: number, turn: number): [number, number] => {
  const angle = turn * 2 * Math.PI - Math.PI / 2;
  return [CENTER + radius * Math.cos(angle), CENTER + radius * Math.sin(angle)];
};

const arcPath = (start: number, end: number): string => {
  if (end - start >= 0.9999) return `${arcPath(0, 0.5)} ${arcPath(0.5, 1)}`;
  const large = end - start > 0.5 ? 1 : 0;
  const [ox1, oy1] = pointAt(OUTER, start);
  const [ox2, oy2] = pointAt(OUTER, end);
  const [ix2, iy2] = pointAt(INNER, end);
  const [ix1, iy1] = pointAt(INNER, start);
  return [
    `M ${String(ox1)} ${String(oy1)}`,
    `A ${String(OUTER)} ${String(OUTER)} 0 ${String(large)} 1 ${String(ox2)} ${String(oy2)}`,
    `L ${String(ix2)} ${String(iy2)}`,
    `A ${String(INNER)} ${String(INNER)} 0 ${String(large)} 0 ${String(ix1)} ${String(iy1)}`,
    'Z',
  ].join(' ');
};

const Donut = ({
  slices,
  caption,
  total,
}: {
  slices: DonutSlice[];
  caption: string;
  total: number;
}) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const [tipAt, setTipAt] = useState<{ x: number; y: number } | null>(null);
  const [svgEl, setSvgEl] = useState<SVGSVGElement | null>(null);
  let turn = 0;
  const arcs = slices.map((slice, index) => {
    const start = turn;
    turn += slice.share / 100;
    return { slice, index, start, end: turn };
  });
  const tip = hovered === null ? null : arcs[hovered];
  const open = (index: number): void => {
    const arc = arcs[index];
    if (arc === undefined || svgEl === null) return;
    const rect = svgEl.getBoundingClientRect();
    const [x, y] = pointAt(OUTER, (arc.start + arc.end) / 2);
    setHovered(index);
    setTipAt({ x: rect.left + (x / SIZE) * rect.width, y: rect.top + (y / SIZE) * rect.height });
  };
  const close = (): void => {
    setHovered(null);
    setTipAt(null);
  };
  useEffect(() => {
    if (tipAt === null) return undefined;
    const dismiss = (): void => {
      setHovered(null);
      setTipAt(null);
    };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [tipAt]);

  return (
    <figure className="dash-donut-figure">
      <svg
        ref={setSvgEl}
        className="dash-donut-svg"
        viewBox={`0 0 ${String(SIZE)} ${String(SIZE)}`}
        role="img"
        aria-label={caption}
      >
        <circle
          className="dash-donut-track"
          cx={CENTER}
          cy={CENTER}
          r={LABEL_R}
          strokeWidth={OUTER - INNER}
        />
        {arcs.map(({ slice, index, start, end }) =>
          end - start <= 0 ? null : (
            <path
              key={slice.key}
              className={`dash-donut-slice ${toneOf(slice, index)}`}
              d={arcPath(start, end)}
              onMouseEnter={() => {
                open(index);
              }}
              onMouseLeave={close}
            />
          ),
        )}
        <text className="dash-donut-total" x={CENTER} y={CENTER - 4} textAnchor="middle">
          {formatFigure(total)}
          <tspan className="dash-donut-total-unit" dx={3}>
            {t.qtyUnit}
          </tspan>
        </text>
        <text className="dash-donut-total-label" x={CENTER} y={CENTER + 16} textAnchor="middle">
          {t.defectTypesTotal}
        </text>
      </svg>
      {tip !== null && tip !== undefined && tipAt !== null && (
        <div
          className="dash-line-tip dash-donut-tip"
          role="tooltip"
          style={{ left: `${String(tipAt.x)}px`, top: `${String(tipAt.y)}px` }}
        >
          <span className="dash-line-tip-date">{tip.slice.label}</span>
          <span className="dash-line-tip-value">
            {`${formatFigure(tip.slice.value)} ${t.qtyUnit} · ${formatShare(tip.slice)}`}
          </span>
        </div>
      )}
      <div className="dash-sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{v.itemColumn}</th>
              <th scope="col">{v.qtyColumn}</th>
              <th scope="col">{t.shareColumn}</th>
            </tr>
          </thead>
          <tbody>
            {slices.map((slice) => (
              <tr key={slice.key}>
                <th scope="row">{slice.label}</th>
                <td>{formatFigure(slice.value)}</td>
                <td>{formatShare(slice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
};

export const DefectTypesPanel = ({
  entries,
  tag,
  title = t.phenomena,
  sub = t.defectTypesSub,
  toolbar,
  caption,
  remainder = 0,
}: {
  entries: NamedQty[];
  remainder?: number;
  toolbar?: ReactNode;
  caption?: string;
  tag: string;
  sub?: string | null;
  title?: string;
}) => {
  const [shown, setShown] = useState<number | null>(null);
  const [fitted, setFitted] = useState(false);
  const [tooTall, setTooTall] = useState(false);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [, setRevision] = useState(0);

  useEffect(() => {
    setShown(null);
    setTooTall(false);
  }, [entries]);

  useEffect(() => {
    const body = box?.parentElement;
    const card = box?.closest<HTMLElement>('.dash-panel');
    if (body === null || body === undefined || card === null || card === undefined) {
      return undefined;
    }
    if (typeof ResizeObserver === 'undefined') return undefined;
    let lastHeight = body.clientHeight;
    let lastWidth = body.clientWidth;
    const read = (): void => {
      setFitted(getComputedStyle(card).contain.includes('size'));
    };
    const observer = new ResizeObserver(() => {
      read();
      if (body.clientWidth !== lastWidth) {
        lastWidth = body.clientWidth;
        lastHeight = body.clientHeight;
        setTooTall(false);
        setShown(null);
        setRevision((revision) => revision + 1);
      } else if (body.clientHeight !== lastHeight) {
        lastHeight = body.clientHeight;
        setShown(null);
        setRevision((revision) => revision + 1);
      }
    });
    observer.observe(body);
    read();

    return () => {
      observer.disconnect();
    };
  }, [box]);

  useLayoutEffect(() => {
    const body = box?.parentElement;
    if (body === null || body === undefined || !fitted || tooTall) return;
    if (body.scrollHeight <= body.clientHeight + 1) return;
    const current = shown ?? entries.length;
    const next = current >= entries.length ? entries.length - 2 : current - 1;
    if (next >= 1) setShown(next);
    else setTooTall(true);
  });

  const slices = toDonutSlices(entries, shown ?? entries.length, remainder);
  const total =
    entries.reduce((sum, entry) => sum + Math.max(0, entry.value), 0) + Math.max(0, remainder);

  return (
    <Panel
      title={title}
      sub={sub ?? undefined}
      tag={tag}
      className={tooTall ? undefined : 'dash-qo-fit'}
    >
      {toolbar}
      <div ref={setBox} className="dash-donut">
        {entries.length === 0 ? (
          <NoRecords />
        ) : (
          <>
            <Donut slices={slices} caption={caption ?? title} total={total} />
            <ul className="dash-donut-legend">
              {slices.map((slice, index) => (
                <li key={slice.key} className="dash-donut-legend-row">
                  <span className={`dash-donut-key ${toneOf(slice, index)}`} aria-hidden="true" />
                  <span className="dash-donut-name" title={slice.label}>
                    {slice.label}
                  </span>
                  <span className="dash-donut-qty">
                    {formatFigure(slice.value)}
                    <span className="dash-donut-unit">{t.qtyUnit}</span>
                  </span>
                  <span className="dash-donut-share">{formatShare(slice)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Panel>
  );
};
