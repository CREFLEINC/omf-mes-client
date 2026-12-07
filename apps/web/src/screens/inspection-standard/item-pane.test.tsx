import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { inspectionItemSpecFixtures } from './fixtures';
import { toItemDrafts } from './item-order';
import { ItemPane, specPatch, tolMinusOf, tolPlusOf } from './item-pane';
import type { ItemDraft } from './types';

const renderPane = (overrides: Partial<Parameters<typeof ItemPane>[0]> = {}) => {
  const onRemove = vi.fn<(draftId: string) => void>();
  const onReorder = vi.fn<(from: number, to: number) => void>();

  render(
    <ItemPane
      drafts={toItemDrafts(inspectionItemSpecFixtures)}
      uomLabel={(uomId) => (uomId === '41' ? 'EA · 개' : uomId)}
      dataTypeLabel={(code) => (code === 'NUMERIC' ? '수치' : code)}
      isLoading={false}
      isVersionSelected
      loadError={null}
      optionsNotice={null}
      isEditable
      banner={null}
      onRemove={onRemove}
      onReorder={onReorder}
      {...overrides}
    />,
  );

  return { onRemove, onReorder, user: userEvent.setup() };
};

const itemRows = (): HTMLElement[] =>
  within(screen.getByRole('region', { name: '검사 항목' }))
    .getAllByRole('row')
    .slice(1);

describe('ItemPane — 표', () => {
  /*
   * 마지막 「순서 변경」 열은 디자인 시스템이 렌더한다 — 화면이 정하는 것은 앞의 여섯이다. 유형 · 목표 · 범위는 「규격」 한 칸
   * 두 층으로 합쳤다(사용자 결정 2026-12-07 시안 B).
   */
  it('화면이 정한 여섯 열을 낸다 — 규격은 한 칸이다', () => {
    renderPane();

    /* 머리칸에는 열 순서 손잡이 아이콘 글자(drag_indicator)가 함께 있다 — 이름만 견준다. */
    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers.slice(0, 6)).toEqual(['순서', '항목', '규격', '측정 횟수', '판정', '편집']);
  });

  /* 서버 채번은 서버 재량이다 — 그 값을 그대로 보이면 사용자가 그것을 자료로 읽는다. */
  it('서버가 순서 값 10·20을 줘도 표시 번호는 1·2다', () => {
    renderPane();

    const rows = itemRows();
    expect(within(rows[0]!).getByText('1')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('2')).toBeInTheDocument();

    const region = screen.getByRole('region', { name: '검사 항목' });
    expect(within(region).queryByText('10')).not.toBeInTheDocument();
    expect(within(region).queryByText('20')).not.toBeInTheDocument();
  });

  it('항목 칸에 코드와 이름을 함께 낸다 — 코드가 앞이다', () => {
    renderPane();

    expect(screen.getByText('SYN-ITEM-CODE-01 · 합성 항목 A')).toBeInTheDocument();
  });

  /* 잘린 이름만 커서를 두면 힌트로 다 보인다(사용자 지시 2026-11-27) — 다 보이는 이름에는 같은 글을 또 띄우지 않는다. */
  it('항목 이름이 잘렸을 때 칸에 커서를 두면 힌트로 전체를 낸다', async () => {
    renderPane();

    const name = screen.getByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    /* jsdom 은 배치를 하지 않는다 — 글 폭 · 칸 폭을 정해 잘린 상태를 만든다. */
    Object.defineProperty(name, 'clientWidth', { configurable: true, value: 100 });
    Object.defineProperty(name, 'scrollWidth', { configurable: true, value: 180 });
    fireEvent.mouseEnter(name.parentElement!);

    expect(await screen.findByRole('tooltip')).toHaveTextContent('SYN-ITEM-CODE-01 · 합성 항목 A');
  });

  /* 규격 한 칸 두 층(시안 B) — 위는 도면 표기 · 단위, 아래는 판정 한계. */
  /* 한 줄(사용자 결정 2026-12-07 안 A) — 아래 한계 줄은 걷었다. */
  it('규격은 「목표 ±공차 단위」 한 줄이다', () => {
    renderPane();

    const row = itemRows()[0]!;
    expect(within(row).getByText('10 ±1 ea')).toBeInTheDocument();
    expect(within(row).queryByText('9~11')).not.toBeInTheDocument();
  });

  /* 숫자 항목이 아니면 규격 대신 검사값 유형을 적는다. */
  it('숫자 항목이 아니면 규격 칸에 검사값 유형을 적는다', () => {
    renderPane();

    expect(within(itemRows()[1]!).getByText('PENDING')).toBeInTheDocument();
  });

  /* 필수는 항목 이름 앞 라벨, 판정 칸은 자동판정 여부만 말한다(검사 조회·판정 표와 같다 · #196). */
  it('필수 항목에는 이름 앞에 필수 라벨이 서고 판정 칸은 자동판정 여부를 낸다', () => {
    renderPane();

    expect(screen.getAllByText('필수').length).toBeGreaterThan(0);
    expect(screen.getByText('자동판정')).toBeInTheDocument();
    expect(screen.getByText('없음')).toBeInTheDocument();
  });

  /* 항목 창은 걷었다(사용자 지시 2026-12-07) — 줄에는 삭제 단추만 남는다. */
  it('행 아이콘 버튼의 접근 이름에 표시 번호가 들어가고, 수정 창 단추는 없다', () => {
    renderPane();

    expect(screen.queryByRole('button', { name: '1번 항목 수정' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2번 항목 삭제' })).toBeInTheDocument();
  });

  it('0건이면 첫 등록을 권한다', () => {
    renderPane({ drafts: [] });

    expect(screen.getByText('등록된 검사 항목이 없습니다')).toBeInTheDocument();
  });

  it('버전을 고르기 전에는 선택 안내를 낸다', () => {
    renderPane({ drafts: [], isVersionSelected: false });

    expect(screen.getByText('버전을 선택하세요')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('조회 실패 표시가 있으면 표와 빈 상태를 함께 내지 않는다', () => {
    renderPane({ drafts: [], loadError: <p>불러오지 못했습니다</p> });

    expect(screen.getByText('불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 검사 항목이 없습니다')).not.toBeInTheDocument();
  });
});

describe('ItemPane — 편집', () => {
  it('행의 삭제를 누르면 그 초안 키를 알린다', async () => {
    const { onRemove, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '1번 항목 삭제' }));

    expect(onRemove).toHaveBeenCalledWith('saved:5101');
  });

  /*
   * 디자인 시스템에 「이동만 비활성」 스위치가 없다 —
   * 눌러도 아무 일이 없는 버튼을 남기는 것보다 열 자체를 내지 않는 편이 정직하다.
   */
  it('잠긴 버전에서는 순서 이동 열 자체가 렌더되지 않는다', () => {
    renderPane({ isEditable: false });

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    /* 잠긴 버전에는 편집 열도 없다 — 누를 수 없는 단추만 줄마다 남기지 않는다(#196). */
    expect(headers).toHaveLength(5);
    expect(headers).not.toContain('순서 변경');
    expect(headers).not.toContain('편집');
  });

  /* 순서는 번호 칸 손잡이로 바꾼다 — DS 화살표 열은 걷었다(사용자 지시 2026-12-07). */
  it('고칠 수 있으면 번호 칸이 순서 손잡이고, Alt + 아래 화살표로 한 칸 옮긴다', async () => {
    const onReorder = vi.fn();
    renderPane({ onReorder });

    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers).not.toContain('순서 변경');
    expect(screen.queryByRole('button', { name: /아래로|위로/ })).not.toBeInTheDocument();
    const grip = screen.getByRole('button', { name: /1번 항목 순서 바꾸기/ });
    grip.focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(onReorder).toHaveBeenCalledWith(0, 1);
  });

  it('잠긴 버전에서는 번호 칸에 손잡이가 없다', () => {
    renderPane({ isEditable: false });

    expect(screen.queryByRole('button', { name: /순서 바꾸기/ })).not.toBeInTheDocument();
  });

  /* 잠긴 버전에서는 누를 수 없는 추가 · 수정 · 삭제 · 저장 단추를 두지 않고, 표 위 안내 줄도 두지 않는다(#196). */
  it('잠긴 버전에서는 추가·수정·삭제·저장 단추와 표 위 안내 줄이 없다', () => {
    renderPane({ isEditable: false });

    expect(screen.queryByRole('button', { name: '항목 추가' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1번 항목 수정' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1번 항목 삭제' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '임시 저장' })).not.toBeInTheDocument();
    expect(
      screen.queryByText('검사 항목을 추가하려면 신규 버전을 발행하세요.'),
    ).not.toBeInTheDocument();
  });
});

/* 항목 창 대신 한 줄에서 모든 칸을 고친다(사용자 지시 2026-12-07). */
describe('ItemPane — 줄에서 바로 고치기', () => {
  const inlineEdit = (onChange = vi.fn()) => ({
    baseline: toItemDrafts(inspectionItemSpecFixtures),
    errorsOf: () => ({}),
    showErrors: false,
    onChange,
    options: {
      dataType: () => [
        { value: 'NUMERIC', label: '수치' },
        { value: 'BOOLEAN', label: '불리언' },
      ],
      uom: () => [{ value: '41', label: 'EA · 개' }],
      method: () => [],
    },
  });

  it('코드 · 유형 · 단위 · 필수 칸이 줄에 있고 방법 · 장비 열 · 자세히 단추는 없다', () => {
    renderPane({ inlineEdit: inlineEdit() });

    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    for (const name of ['코드', '유형', '단위', '필수']) {
      expect(headers).toContain(name);
    }
    /* 방법 · 장비 열은 걷었다(사용자 지시 2026-12-07). */
    expect(headers).not.toContain('방법');
    expect(headers).not.toContain('장비');
    expect(screen.getByRole('textbox', { name: '1번 항목 코드' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '1번 항목 필수' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1번 항목 수정' })).not.toBeInTheDocument();
  });

  it('필수 확인칸을 누르면 그 줄의 필수 값을 바꾼다', async () => {
    const onChange = vi.fn();
    const { user } = renderPane({ inlineEdit: inlineEdit(onChange) });
    const box = screen.getByRole('checkbox', { name: '1번 항목 필수' });
    const before = (box as HTMLInputElement).checked;

    await user.click(box);

    expect(onChange).toHaveBeenCalledWith('saved:5101', { requiredFlag: !before });
  });

  /* 판정은 자동 · 수동 토글(사용자 지시 2026-12-07). */
  it('판정 토글을 끄면 그 줄을 수동 판정으로 바꾼다', async () => {
    const onChange = vi.fn();
    const { user } = renderPane({ inlineEdit: inlineEdit(onChange) });
    const toggle = screen.getByRole('switch', { name: '1번 항목 판정' });
    expect(toggle).toBeChecked();

    await user.click(toggle);

    expect(onChange).toHaveBeenCalledWith('saved:5101', { automaticJudgment: false });
  });
});

/* 규격 다섯 칸(기준값 · 공차 + · 공차 − · 하한 · 상한) — 저장 값은 기준값 · 하한 · 상한, 공차는 셈한다(시안 B · dx-vina 검사 기준서). */
describe('규격 칸 셈 — specPatch', () => {
  const spec = (target: string, lower: string, upper: string) =>
    ({ targetValue: target, lowerLimit: lower, upperLimit: upper }) as ItemDraft;

  it('공차를 고치면 기준값 ± 공차로 상한 · 하한을 정한다', () => {
    expect(specPatch(spec('6.76', '6.66', '6.86'), 'tolPlus', '0.2')).toEqual({
      upperLimit: '6.96',
    });
    expect(specPatch(spec('6.76', '6.66', '6.86'), 'tolMinus', '0.05')).toEqual({
      lowerLimit: '6.71',
    });
    expect(specPatch(spec('6.76', '6.66', '6.86'), 'tolPlus', '')).toEqual({ upperLimit: '' });
  });

  it('기준값을 고치면 공차를 그대로 두고 상한 · 하한을 옮긴다', () => {
    expect(specPatch(spec('6.76', '6.66', '6.86'), 'targetValue', '7')).toEqual({
      targetValue: '7',
      upperLimit: '7.1',
      lowerLimit: '6.9',
    });
  });

  it('숫자로 읽히지 않는 중간 글이면 셈하지 않는다', () => {
    expect(specPatch(spec('6.76', '6.66', '6.86'), 'tolPlus', '-')).toEqual({});
    expect(specPatch(spec('6.76', '6.66', '6.86'), 'targetValue', '-')).toEqual({
      targetValue: '-',
    });
    /* 기준값이 없으면 공차로 한계를 셈할 수 없다. */
    expect(specPatch(spec('', '1', '2'), 'tolPlus', '0.1')).toEqual({});
  });

  it('공차는 상한 − 기준값 · 기준값 − 하한이고, 한쪽이 비면 빈 글', () => {
    expect(tolPlusOf(spec('6.76', '6.66', '6.86'))).toBe('0.1');
    expect(tolMinusOf(spec('6.76', '6.66', '6.86'))).toBe('0.1');
    expect(tolPlusOf(spec('6.76', '6.66', ''))).toBe('');
  });
});
