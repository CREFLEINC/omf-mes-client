import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  DS_AXIS_LABEL_SELECTOR,
  TrendPanel,
  gapNoteRuns,
  labelStepOf,
  placeTip,
  toPointPositions,
  toTipDate,
} from './trend-panel';
import type { DashboardTrendView } from './types';

const view: DashboardTrendView = {
  seriesName: '생산량',
  unit: 'EA',
  targetValue: null,
  asOfText: null,
  points: [
    { label: '10-14', value: 1_250_000 },
    { label: '10-15', value: 0 },
    { label: '10-16', value: 32_000 },
  ],
};

/** 점 툴팁(사용자 결정 2026-10-16) — 날짜 · 정확한 생산량(천 단위 · 단위). */
describe('TrendPanel 점 툴팁', () => {
  it('마우스를 올리면 날짜 · 생산량이 보이고, 떠나면 닫힌다', async () => {
    const user = userEvent.setup();
    render(<TrendPanel view={view} baseDate="2026-10-16" isLoading={false} />);

    const hit = screen.getByRole('button', { name: '2026-10-14 1,250,000 EA' });
    await user.hover(hit);
    expect(screen.getByRole('tooltip')).toHaveTextContent(/2026-10-14.*1,250,000/);
    await user.unhover(hit);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('키보드 포커스로도 보이고 Esc 로 닫힌다', async () => {
    const user = userEvent.setup();
    render(<TrendPanel view={view} baseDate="2026-10-16" isLoading={false} />);

    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent(/2026-10-14.*1,250,000/);
    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent(/2026-10-15.*0/);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('누르면(터치 탭) 고정되고, 다른 곳을 누르면 닫힌다', () => {
    render(
      <div>
        <p>바깥</p>
        <TrendPanel view={view} baseDate="2026-10-16" isLoading={false} />
      </div>,
    );
    const hit = screen.getByRole('button', { name: '2026-10-16 32,000 EA' });

    fireEvent.click(hit);
    expect(screen.getByRole('tooltip')).toHaveTextContent(/2026-10-16.*32,000/);
    fireEvent.pointerDown(screen.getByText('바깥'));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('말풍선은 두 줄 — 날짜(연도 포함) · 수량(천 단위) + 단위', async () => {
    const user = userEvent.setup();
    render(<TrendPanel view={view} baseDate="2026-10-16" isLoading={false} />);

    await user.hover(screen.getByRole('button', { name: '2026-10-14 1,250,000 EA' }));
    const tip = screen.getByRole('tooltip');
    expect(tip.querySelector('.dash-trend-tip-date')).toHaveTextContent('2026-10-14');
    expect(tip.querySelector('.dash-trend-tip-value')).toHaveTextContent('1,250,000EA');
    expect(tip.querySelector('.dash-trend-tip-unit')).toHaveTextContent('EA');
  });

  it('날짜 연도 — 기준일 연도, 기준일보다 뒤의 월-일이면 지난해, 꼴이 다르면 그대로', () => {
    expect(toTipDate('10-13', '2026-10-16')).toBe('2026-10-13');
    expect(toTipDate('12-30', '2027-01-03')).toBe('2026-12-30');
    expect(toTipDate('기타', '2026-10-16')).toBe('기타');
    expect(toTipDate('10-13', null)).toBe('10-13');
  });

  it('말풍선 자리 — 위가 비면 위, 좌우 끝에서는 안쪽으로만 밀고, 이웃 점을 가리면 아래로', () => {
    const size = { width: 100, height: 40 };
    /* 오른쪽 끝 점 — 위로 열되 영역 안으로 민다. */
    const last = { x: 624, y: 180 };
    expect(placeTip(last, size, [last], 640)).toEqual({ left: 540, top: 128 });
    /* 위에 이웃 점이 있으면 아래로(영역 안일 때). */
    const low = { x: 300, y: 100 };
    const neighbour = { x: 330, y: 70 };
    expect(placeTip(low, size, [low, neighbour], 640).top).toBe(112);
    /* 아래 자리가 없고 위에서 이웃 점을 가리면 그 점보다 더 위로. */
    const end = { x: 624, y: 180 };
    const beside = { x: 560, y: 160 };
    const placed = placeTip(end, size, [beside, end], 640);
    expect(placed.top + size.height).toBeLessThan(beside.y - 6);
    /* 왼쪽 끝 점 — y축 글자를 덮지 않게 그림 영역 앞에서 멈춘다. */
    const first = { x: 40, y: 180 };
    expect(placeTip(first, size, [first], 640).left).toBe(34);
    /* 맨 위 점은 위로 나갈 수 없어 아래로. */
    const top = { x: 300, y: 20 };
    expect(placeTip(top, size, [top], 640).top).toBe(32);
  });

  it('점 위치는 DS 차트와 같은 식 — 좌우 여백 안에 고르게, 0 은 바닥 · 상한은 위 끝', () => {
    const positions = toPointPositions(view.points, 640, 1_500_000);
    expect(positions.map((point) => point.x)).toEqual([40, 332, 624]);
    expect(positions[1]?.y).toBe(188);
    expect(toPointPositions([{ label: 'a', value: 1_500_000 }], 640, 1_500_000)[0]?.y).toBe(16);
  });
});

describe('TrendPanel 날짜 이름표 솎기', () => {
  it('점이 많으면 그림 폭에 들어가는 만큼만 보인다 — DS 가로축 글자를 찾지 못하면 실패(내부 클래스 의존)', () => {
    const many: DashboardTrendView = {
      ...view,
      points: Array.from({ length: 92 }, (_, index) => ({
        label: `L${String(index)}`,
        value: index * 10,
      })),
    };
    const { container } = render(<TrendPanel view={many} isLoading={false} />);

    const labels = container.querySelectorAll<SVGTextElement>(DS_AXIS_LABEL_SELECTOR);
    expect(labels).toHaveLength(92);
    const shown = [...labels].filter((label) => label.style.visibility !== 'hidden');
    expect(shown.length).toBeLessThan(92);
    expect(shown[0]?.textContent).toBe('L0');
    /* 툴팁 자리(날짜 칸 단추)는 그대로 92개. */
    expect(container.querySelectorAll('.dash-trend-hit')).toHaveLength(92);
  });

  it('간격 계산 — 폭 640 에 9점은 모두, 92점은 솎는다', () => {
    expect(labelStepOf(9, 640)).toBe(1);
    expect(labelStepOf(92, 640)).toBe(10);
  });
});

/** 기록 없는 날(사용자 결정 2026-10-19) — `null` 은 0 과 다르게 띠 · 「실적 없음」 · 끊긴 선으로. */
describe('TrendPanel 기록 없는 날', () => {
  it('null 인 날에 「실적 없음」 띠, 툴팁도 「실적 없음」, 0 인 날은 그대로 점', () => {
    const gapped: DashboardTrendView = {
      ...view,
      points: [
        { label: '10-14', value: 1_250_000 },
        { label: '10-15', value: 0 },
        { label: '10-16', value: null },
        { label: '10-17', value: 32_000 },
      ],
    };
    const { container } = render(
      <TrendPanel view={gapped} baseDate="2026-10-17" isLoading={false} />,
    );

    expect(container.querySelector('.dash-trend-gapped')).not.toBeNull();
    expect(container.querySelectorAll('.dash-gap-band')).toHaveLength(1);
    expect(screen.getByText('실적 없음')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2026-10-16 실적 없음' })).toBeInTheDocument();
    /* 앞 세 점 중 기록 있는 둘(1,250,000 · 0)은 실선, 10-17 은 혼자 남은 점 + 점선으로 이어진다. */
    expect(container.querySelectorAll('.dash-trend-gap-line')).toHaveLength(1);
    expect(container.querySelectorAll('.dash-trend-gap-bridge')).toHaveLength(1);
    expect(container.querySelectorAll('.dash-trend-gap-solo')).toHaveLength(1);
    /* 화면 낭독기 요약도 0 이 아니라 「실적 없음」. */
    expect(screen.getByRole('img', { name: /10-16 실적 없음/ })).toBeInTheDocument();
  });

  it('기록 없는 날이 없으면 DS 차트 그대로', () => {
    const { container } = render(
      <TrendPanel view={view} baseDate="2026-10-16" isLoading={false} />,
    );
    expect(container.querySelector('.dash-trend-gapped')).toBeNull();
  });
});

/** #1910 — 실적이 하나도 없는 기간(실증 U06). */
describe('TrendPanel 실적 없는 기간', () => {
  const empty: DashboardTrendView = {
    ...view,
    seriesName: '서버 계열 이름',
    points: [
      { label: '12-01', value: null },
      { label: '12-02', value: null },
      { label: '12-03', value: null },
    ],
  };

  it('세로축이 소수가 아니라 정수 눈금', () => {
    const { container } = render(
      <TrendPanel view={empty} baseDate="2026-12-03" isLoading={false} />,
    );
    /* DS 세로축 눈금 글자(가로축 날짜는 `_axisText_`). */
    const ticks = [...container.querySelectorAll('svg [class*="_tickText_"]')].map(
      (node) => node.textContent ?? '',
    );

    expect(ticks).toEqual(['0', '1', '2', '3', '4']);
  });

  it('기간 전체가 비면 「실적 없음」 한 번, 그림 가운데', () => {
    const { container } = render(
      <TrendPanel view={empty} baseDate="2026-12-03" isLoading={false} />,
    );
    const notes = [...container.querySelectorAll('.dash-gap-note')];

    expect(notes).toHaveLength(1);
    expect(notes[0]?.getAttribute('text-anchor')).toBe('middle');
    /* 띠는 그대로 날마다. */
    expect(container.querySelectorAll('.dash-gap-band')).toHaveLength(3);
  });

  it('이어진 빈 날은 한 묶음 — 왼쪽 끝 묶음은 왼쪽 맞춤, 오른쪽 끝은 오른쪽, 가운데는 가운데', () => {
    const values = [null, null, 5, null, 7, null].map((value) => ({ value }));

    expect(gapNoteRuns(values)).toEqual([
      { first: 0, last: 1, anchor: 'start' },
      { first: 3, last: 3, anchor: 'middle' },
      { first: 5, last: 5, anchor: 'end' },
    ]);
  });

  it('계열 이름은 서버 이름이 아니라 화면 문구', () => {
    render(<TrendPanel view={empty} baseDate="2026-12-03" isLoading={false} />);

    expect(
      screen.getByRole('img', { name: /^일일 생산실적: 12-01 실적 없음/ }),
    ).toBeInTheDocument();
  });
});
