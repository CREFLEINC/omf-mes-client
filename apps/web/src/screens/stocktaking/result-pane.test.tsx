import { ToastProvider } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ResultPane } from './result-pane';
import type { ResultView } from './types';

const t = messages.stocktaking;

const OPENED: ResultView = { kind: 'opened', countNo: 'IC-2026-900014' };

/**
 * 마감 결과. **상태 코드는 서버가 준 값 그대로**이고, 픽스처가 실제로 쓰는 합성 값이다 —
 * 화면이 이 값으로 분기하면 그 자리에서 걸린다(감지기 M59).
 *
 * **차이 0이 기본이다** — 이 화면의 마감 게이트가 차이 0을 요구하므로(`close-guard.ts`)
 * 그것이 보통의 마감 결과다. 차이가 남은 갈래는 **서버가 마감 응답에 그렇게 담아 준 경우**이고
 * (요약도 상태 코드도 응답이 준 값 그대로다), 아래에서 그 갈래를 따로 세운다.
 */
const CLOSED: ResultView = {
  kind: 'closed',
  inventoryCountId: 9001,
  warehouseId: 11,
  countNo: 'IC-2026-900011',
  statusCode: 'SAMPLE_COUNT_STATUS_A',
  summary: { plannedCount: 40, countedCount: 40, uncountedCount: 0, varianceCount: 0 },
};

/** 차이가 남은 채로 마감된 갈래 — **조정 등록 링크가 서는 유일한 갈래**다(D-18). */
const CLOSED_WITH_VARIANCE: ResultView = {
  ...CLOSED,
  summary: { plannedCount: 40, countedCount: 40, uncountedCount: 0, varianceCount: 3 },
};

/** 앱과 같은 문맥 — 라우터, 그리고 조정 완료를 알리는 짧은 알림(`useToast`)의 공급자. */
const renderPane = (result: ResultView = OPENED) =>
  render(
    <ToastProvider>
      <MemoryRouter>
        <ResultPane result={result} />
      </MemoryRouter>
    </ToastProvider>,
  );

const resultRegion = (): HTMLElement => screen.getByRole('status', { name: t.result.label });

const closedRegion = (): HTMLElement => screen.getByRole('status', { name: t.result.closedLabel });

describe('ResultPane — 개시 갈래', () => {
  /* **C29** — 만들어진 실사의 **업무 번호**를 낸다. 그것이 사용자가 나중에 찾을 때 쓰는 값이다. */
  it('만들어진 실사번호를 낸다', () => {
    renderPane();

    expect(within(resultRegion()).getByText(t.result.openedNo)).toBeInTheDocument();
    expect(within(resultRegion()).getByText('IC-2026-900014')).toBeInTheDocument();
  });

  /*
   * **#44** — 결과 구획 어디에도 내부 번호가 없다. 받는 타입에 자리 자체가 없어 낼 값이 없다 —
   * `inventoryCountNo`는 사용자 대면 업무 번호라 내는 것이 맞고, 그 구분을 여기서 고정한다.
   */
  it('내부 번호를 내지 않는다', () => {
    const { container } = renderPane();

    /* 짝 방향 — 업무 번호는 실제로 보인다(아무것도 안 그려서 통과하는 것이 아니다). */
    expect(within(resultRegion()).getByText('IC-2026-900014')).toBeInTheDocument();
    expect(container.textContent ?? '').not.toContain('9001');
    expect(container.textContent ?? '').not.toContain('9101');
  });

  /*
   * **사용자가 부르지 않은 시점에 나타나는 내용**이라 살아 있는 영역으로 알린다.
   * 알리지 않으면 화면을 보지 않는 사용자에게는 아무 일도 일어나지 않은 것이 된다.
   */
  it('살아 있는 영역으로 알린다', () => {
    renderPane();

    expect(resultRegion()).toBeInTheDocument();
  });

  /*
   * **어디로도 이동하지 않는다.** 만들어진 실사는 같은 화면의 아래 구획에서 이어 다루므로
   * 갈 곳이 없다 — 링크나 버튼을 두면 없는 화면으로 가는 경로가 생긴다. PR ④의 「조정 등록」이
   * 같은 규칙을 더 센 형태로 받으므로(이슈 §5 ⚠) 그 잣대를 여기서 미리 세워 둔다.
   */
  it('결과 구획에 이동 수단을 두지 않는다', () => {
    renderPane();

    /* 짝 방향 — 구획은 실제로 그려졌다. */
    expect(within(resultRegion()).getByText('IC-2026-900014')).toBeInTheDocument();
    expect(within(resultRegion()).queryAllByRole('link')).toHaveLength(0);
    expect(within(resultRegion()).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('ResultPane — 마감 갈래', () => {
  /*
   * **계획 결정 14** — **한 자리에 하나만** 보인다. 라벨까지 갈리는 것이
   * 그 규칙의 실물이라, 마감 결과가 섰을 때 개시 갈래의 라벨·안내가 함께 서 있으면 안 된다.
   */
  it('마감 갈래에는 개시 갈래가 보이지 않는다', () => {
    renderPane(CLOSED);

    expect(closedRegion()).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });

  /** 무엇을 마감했는지 — **업무 번호**로 낸다. 사용자가 나중에 이 실사를 찾을 때 쓰는 값이다. */
  it('마감한 실사번호를 낸다', () => {
    renderPane(CLOSED);

    expect(within(closedRegion()).getByText(t.result.closedNo)).toBeInTheDocument();
    expect(within(closedRegion()).getByText('IC-2026-900011')).toBeInTheDocument();
  });

  /*
   * **완료 조건 C57 · 감지기 M59** — 상태 코드를 **그대로** 낸다.
   *
   * 실측 근거가 있다: 목 서버의 `:close` 200 응답이 `IN_PROGRESS`를 되돌려 준다. 값으로
   * 「마감됨」을 판정했다면 그 자리에서 거짓말을 한다 — 값 집합이 확정되지도 않았다
   * (`omf-mes#64` · 공유계약 G-2).
   *
   * **픽스처가 실제로 쓰는 값 둘로 센다.** 코드가 달라져도 라벨·안내가 그대로여야 한다 —
   * 한 값만 재면 그 값에만 붙는 분기를 넣어도 통과한다.
   */
  it.each(['SAMPLE_COUNT_STATUS_A', 'SAMPLE_COUNT_STATUS_C'])(
    '상태 코드 %s를 해석하지 않고 그대로 낸다',
    (statusCode) => {
      renderPane({ ...CLOSED, statusCode });

      expect(within(closedRegion()).getByText(t.result.closedStatus)).toBeInTheDocument();
      expect(within(closedRegion()).getByText(statusCode)).toBeInTheDocument();
    },
  );

  /*
   * **마감 시점의 요약이 결과에 박혀 있다.** 그 뒤 다른 실사를 골라 위 구획의 요약이 바뀌어도
   * 「무엇을 마감했는가」가 흔들리지 않는다 — 위 구획을 다시 읽으라고만 하면 그 순간의 사실이
   * 어디에도 남지 않는다.
   */
  it('마감 시점의 요약 4칸을 그대로 낸다', () => {
    renderPane({
      ...CLOSED,
      summary: { plannedCount: 40, countedCount: 38, uncountedCount: 0, varianceCount: 0 },
    });

    for (const label of [
      t.detail.planned,
      t.detail.counted,
      t.detail.uncounted,
      t.detail.variance,
    ]) {
      expect(within(closedRegion()).getByText(label)).toBeInTheDocument();
    }

    expect(within(closedRegion()).getByText(t.detail.countValue(40))).toBeInTheDocument();
    expect(within(closedRegion()).getByText(t.detail.countValue(38))).toBeInTheDocument();
  });

  /* 재고조정 탭을 없앴다(omf-all-around#394) — 차이가 남은 마감에는 재고조정 창을 여는 [조정 등록]이 선다. */
  it('차이가 남은 마감에는 조정 등록 버튼이 선다', () => {
    renderPane(CLOSED_WITH_VARIANCE);

    expect(
      within(closedRegion()).getByRole('button', { name: t.actions.adjustment }),
    ).toBeInTheDocument();
    /* 왜 이 마감에만 버튼이 있는지 — 서버가 준 건수를 그대로 인용한다. */
    expect(within(closedRegion()).getByText(t.result.adjustmentNote(3))).toBeInTheDocument();
  });

  /* 버튼은 이름-값 목록 밖에 선다 — 안에 두면 보조기술이 「차이」의 값으로 읽는다. */
  it('조정 등록 버튼이 이름-값 목록 안에 있지 않다', () => {
    renderPane(CLOSED_WITH_VARIANCE);

    const region = closedRegion();
    const definitionList = region.querySelector('dl');

    expect(definitionList).not.toBeNull();
    expect(within(region).getAllByRole('button')).toHaveLength(1);
    expect(definitionList?.querySelectorAll('button').length).toBe(0);
  });

  /*
   * **완료 조건 C48 · 갱신된 감지기의 짝** — 차이가 0인 마감에는 **링크도 버튼도 없다**.
   * 조정할 것이 없는 자리에 길을 두면 사용자는 무엇을 조정하러 가는지 모른 채 화면을 연다.
   *
   * **개수까지 센다** — 「링크가 없다」만 재면 옆에 비활성 버튼을 다시 붙여도 통과한다
   * (자리표시 시절의 모습이 되살아나는 경로가 바로 그것이다).
   */
  it('차이가 0인 마감에는 링크도 버튼도 없다', () => {
    renderPane(CLOSED);

    /* 짝 양성 — 마감 결과 자체는 실제로 그려졌다. */
    expect(within(closedRegion()).getByText('IC-2026-900011')).toBeInTheDocument();
    expect(within(closedRegion()).queryAllByRole('link')).toHaveLength(0);
    expect(within(closedRegion()).queryAllByRole('button')).toHaveLength(0);
    expect(within(closedRegion()).queryByText(t.result.adjustmentNote(0))).not.toBeInTheDocument();
  });

  it('차이 갈래에는 조정 등록 버튼 하나만 있고 링크는 없다', () => {
    renderPane(CLOSED_WITH_VARIANCE);

    expect(within(closedRegion()).queryAllByRole('button')).toHaveLength(1);
    expect(within(closedRegion()).queryAllByRole('link')).toHaveLength(0);
  });

  /* #44 — 내부 번호는 창에 넘길 뿐 보이는 글자에는 0건이다. */
  it('내부 번호를 글자로 내지 않는다', () => {
    const { container } = renderPane(CLOSED_WITH_VARIANCE);

    expect(within(closedRegion()).getByText('IC-2026-900011')).toBeInTheDocument();

    for (const internalId of ['9001', '9101', '9701']) {
      expect(container.textContent ?? '').not.toContain(internalId);
    }
  });

  /** 차이 0 갈래에도 같은 잣대가 선다 — 그 갈래에는 주소조차 없어 새어 나갈 자리가 더 없다. */
  it('차이 0 갈래의 글자에도 내부 번호가 없다', () => {
    const { container } = renderPane(CLOSED);

    expect(within(closedRegion()).getByText('IC-2026-900011')).toBeInTheDocument();

    for (const internalId of ['9001', '9101', '9701']) {
      expect(container.textContent ?? '').not.toContain(internalId);
    }
  });
});
