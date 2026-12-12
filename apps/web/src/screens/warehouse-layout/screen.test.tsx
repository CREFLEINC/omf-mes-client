import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { PLACED_WORDS } from './location-list';
import {
  BLOB_URL,
  board,
  contentPath,
  loaded,
  locationButton,
  locationSeed,
  locationTable,
  type LocationSeed,
  OLD_ATTACHMENT_ID,
  pathOf,
  renderScreen,
  rowOf,
  stockRow,
  stubBoardRect,
  stubObjectUrls,
  t,
  TREE_ROWS,
  WAREHOUSE_LABEL,
  withDrawing,
  withoutDrawing,
  wl,
  pinName,
} from './test-harness';

stubObjectUrls();

describe('W-CO-08 창고 배치도 — 조건 상자', () => {
  it('⭐ 조회 묶음 하나에 공장 · 유형 다음 창고 선택, 중지된 위치도 보기가 있고 검색칸 · 창고 등록 단추는 없다', async () => {
    renderScreen({ layouts: [withDrawing([])] });

    await loaded();
    expect(screen.queryByRole('button', { name: '창고 추가' })).toBeNull();
    expect(screen.queryByRole('searchbox', { name: wl.filters.searchLabel })).toBeNull();

    const row = screen
      .getByRole('combobox', { name: wl.fields.warehouseType })
      .closest('.warehouse-location-filter-row');
    expect(row).not.toBeNull();
    const controls = Array.from(
      row!.querySelectorAll('[role="combobox"], input[type="checkbox"]'),
    ).map((element) => element.getAttribute('aria-label') ?? element.closest('label')?.textContent);
    expect(controls).toEqual([
      wl.fields.plant,
      wl.fields.warehouseType,
      t.warehouse.select,
      messages.common.includeInactive,
      t.locations.includeInactive,
    ]);
    expect(locationButton('SYN-LOC-07')).toBeInTheDocument();
  });
});

describe('W-CO-08 창고 배치도 — 위치 계층', () => {
  it('⭐ 처음엔 구역만 펼쳐 랙까지 보이고, 펼치면 층이 나온다', async () => {
    const { user } = renderScreen({ layouts: [withDrawing([])], locations: TREE_ROWS });

    await loaded();
    await screen.findByText('Z01-R001');

    expect(within(locationTable()).queryByText('Z01-R001-L01')).toBeNull();

    await user.click(
      within(rowOf('Z01-R001')).getByRole('button', { name: wl.locationTable.expand }),
    );
    expect(within(locationTable()).getByText('Z01-R001-L01')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: wl.locationTable.collapseAll }));
    expect(within(locationTable()).queryByText('Z01-R001')).toBeNull();

    await user.click(screen.getByRole('button', { name: wl.locationTable.expandAll }));
    expect(within(locationTable()).getByText('Z01-R001-L01')).toBeInTheDocument();
  });

  it('⭐ 「구분」 열이 단계 이름을 — 서버가 만든 위치는 역할 이름을 — 보인다', async () => {
    renderScreen({ layouts: [withDrawing([])], locations: TREE_ROWS });

    await loaded();
    await screen.findByText('Z01-R001');

    expect(within(rowOf('Z01')).getByText(wl.values.locationLevels.ZONE)).toBeInTheDocument();
    expect(within(rowOf('Z01-R001')).getByText(wl.values.locationLevels.RACK)).toBeInTheDocument();
    expect(
      within(rowOf('SYS-STAGING')).getByText(wl.values.systemRoles.PUTAWAY_STAGING),
    ).toBeInTheDocument();
    expect(within(rowOf('Z01')).getByText('A구역')).toBeInTheDocument();
  });
});

describe('W-CO-08 창고 배치도 — 도면 보이기', () => {
  it('⭐ 도면 내용을 받아 blob 주소로 그린다 — 화면을 떠나면 그 주소를 되돌려준다', async () => {
    const { contentGets, unmount } = renderScreen({ layouts: [withDrawing()] });

    await loaded();

    const image = await screen.findByRole('img', { name: t.map.imageLabel });

    expect(image).toHaveAttribute('src', BLOB_URL);
    expect(contentGets).toHaveLength(1);
    expect(pathOf(contentGets[0] as Request)).toBe(contentPath(OLD_ATTACHMENT_ID));

    unmount();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith(BLOB_URL);
  });

  it('⛔ 도면을 못 받으면 깨진 그림이 아니라 사유와 다시 불러오기를 낸다(404 포함)', async () => {
    renderScreen({
      layouts: [withDrawing()],
      content: () => jsonResponse({ message: '없는 첨부입니다.' }, { status: 404 }),
    });

    await loaded();

    expect(await screen.findByText(t.map.drawingLoadFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.map.drawingRetry })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: t.map.imageLabel })).toBeNull();
  });

  it('⭐ 표식의 자리가 화면의 말로 읽힌다 — 숫자만 들리지 않는다', async () => {
    renderScreen({ layouts: [withDrawing()] });

    await loaded();

    const pin = within(board()).getByRole('button', { name: pinName('SYN-LOC-07') });

    expect(pin).toHaveAccessibleDescription(t.map.markerPosition(10, 20));
  });
});

describe('W-CO-08 조회 화면 — 읽기 전용 · [수정] (US2)', () => {
  const editorTitle = t.editor.title;

  it('US2-1 SC-003 ⛔ 판을 누르거나 표식을 끌어도 배치가 바뀌지 않는다 — 편집 단추는 [수정] 하나다', async () => {
    const { puts } = renderScreen({ layouts: [withDrawing()] });

    await loaded();
    stubBoardRect(board());

    fireEvent.click(locationButton('SYN-LOC-08'));
    fireEvent.click(board(), { clientX: 140, clientY: 80 });
    expect(within(board()).getAllByRole('button')).toHaveLength(1);

    const pin = within(board()).getByRole('button', { name: pinName('SYN-LOC-07') });
    fireEvent.pointerDown(pin, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      buttons: 1,
      clientX: 60,
      clientY: 50,
    });
    fireEvent.pointerMove(pin, {
      pointerId: 1,
      pointerType: 'mouse',
      buttons: 1,
      clientX: 160,
      clientY: 100,
    });
    fireEvent.pointerUp(pin, { pointerId: 1, pointerType: 'mouse', clientX: 160, clientY: 100 });
    fireEvent.keyDown(pin, { key: 'ArrowRight' });
    expect(pin).toHaveAccessibleDescription(t.map.markerPosition(10, 20));

    expect(screen.getByRole('button', { name: t.editor.open })).toBeInTheDocument();
    for (const name of [t.map.upload, t.map.remove, t.map.reset, t.map.save]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByRole('group', { name: t.map.shape })).toBeNull();
    expect(screen.queryByLabelText(t.map.upload, { selector: 'input' })).toBeNull();
    expect(puts).toHaveLength(0);
  });

  it('US2-2 ⭐ 목록에서 고르면 표식이 강조되고, 안 찍은 위치는 「도면에 없음」이다', async () => {
    const { user } = renderScreen({ layouts: [withDrawing()] });

    await loaded();
    await user.click(locationButton('SYN-LOC-07'));

    expect(within(board()).getByRole('button', { name: pinName('SYN-LOC-07') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText(t.locations.notOnDrawing)).toBeNull();

    await user.click(locationButton('SYN-LOC-08'));

    expect(within(board()).getByRole('button', { name: pinName('SYN-LOC-07') })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('heading', { name: /SYN-LOC-08/ })).toHaveTextContent(
      t.locations.notOnDrawing,
    );
  });

  it('고른 위치를 목록에서 한 번 더 누르면 선택이 풀리고 표식 강조도 꺼진다', async () => {
    const { user } = renderScreen({ layouts: [withDrawing()] });

    await loaded();
    await user.click(locationButton('SYN-LOC-07'));
    expect(within(board()).getByRole('button', { name: pinName('SYN-LOC-07') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(locationButton('SYN-LOC-07'));
    expect(within(board()).getByRole('button', { name: pinName('SYN-LOC-07') })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(locationButton('SYN-LOC-07')).not.toHaveAttribute('aria-current');
  });

  it('위치 줄의 이름 칸을 눌러도 그 위치를 고른다', async () => {
    const { user } = renderScreen({ layouts: [withDrawing()] });

    await loaded();
    await user.click(within(rowOf('SYN-LOC-07')).getByText('합성 위치 가'));

    expect(locationButton('SYN-LOC-07')).toHaveAttribute('aria-current', 'true');
    expect(within(board()).getByRole('button', { name: pinName('SYN-LOC-07') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('US2-3 SC-006 ⛔ 세션 권한에 W-CO-08 이 없으면 [수정]이 없다', async () => {
    renderScreen(
      { layouts: [withDrawing()] },
      { session: { ...SYNTHETIC_SESSION, permissions: ['W-CO-07'] } },
    );

    await loaded();
    expect(screen.queryByRole('button', { name: t.editor.open })).toBeNull();
  });

  it('US2-3 권한이 있으면 [수정]이 서고, 누르면 편집 창이 열린다', async () => {
    const { user } = renderScreen(
      { layouts: [withDrawing()] },
      { session: { ...SYNTHETIC_SESSION, permissions: ['W-CO-08'] } },
    );

    await loaded();
    await user.click(screen.getByRole('button', { name: t.editor.open }));

    expect(await screen.findByRole('dialog', { name: editorTitle })).toBeInTheDocument();
  });

  it('EC-6 ⭐ 편집 창이 열린 동안 창고 선택과 「중지된 위치도 보기」가 잠긴다', async () => {
    const { user } = renderScreen({ layouts: [withDrawing()] });

    await loaded();
    const viewList = screen.getByRole('region', { name: t.panes.locations });
    const viewCheckbox = within(viewList).getByRole('checkbox', {
      name: t.locations.includeInactive,
    });
    expect(viewCheckbox).toBeEnabled();

    await user.click(screen.getByRole('button', { name: t.editor.open }));
    await screen.findByRole('dialog', { name: editorTitle });

    expect(viewCheckbox).toBeDisabled();
    expect(within(viewList).getByLabelText(t.warehouse.select)).toBeDisabled();
  });

  it('EC-10 ⭐ 위치가 없는 창고면 창고·Location 화면에서 등록하라고 알리고, 위치를 만드는 단추는 없다(FR-012)', async () => {
    renderScreen({ layouts: [withoutDrawing([])], locations: [] });

    await loaded();

    expect(screen.getByText(t.locations.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(t.locations.emptyGuide(wl.title))).toBeInTheDocument();
    for (const name of [wl.bulkCreate.open, wl.actions.addRack, '창고 추가']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });
});

describe('W-CO-08 조회 화면 — 재고 (US2)', () => {
  const STOCK_MARKERS = [
    { locationId: 7, x: 0.2, y: 0.2 },
    { locationId: 9, x: 0.4, y: 0.4 },
    { locationId: 3, x: 0.6, y: 0.6 },
  ];
  const BALANCES = [stockRow(9, 'ITEM-A', 'LOT-1', 12), stockRow(9, 'ITEM-B', null, 3)];

  const stockTable = (): HTMLElement => screen.getByRole('table', { name: /재고$/ });

  it('US2-4 SC-007 ⭐ 재고 있는 위치(와 그 위 랙)는 기본 모양, 빈 위치는 옅은 모양이고 범례가 선다', async () => {
    renderScreen({
      layouts: [withDrawing(STOCK_MARKERS)],
      locations: TREE_ROWS,
      balances: BALANCES,
    });

    await loaded();

    await waitFor(() => {
      expect(within(board()).getByRole('button', { name: pinName('SYS-STAGING') })).toHaveClass(
        'marker-overlay-pin-muted',
      );
    });
    expect(within(board()).queryByRole('button', { name: pinName('Z01-R001-L01') })).toBeNull();
    expect(within(board()).getByRole('button', { name: pinName('Z01-R001') })).not.toHaveClass(
      'marker-overlay-pin-muted',
    );
    expect(screen.getByText(t.stock.legendStocked)).toBeInTheDocument();
    expect(screen.getByText(t.stock.legendEmpty)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.stock.legendNote })).toBeInTheDocument();
  });

  it('US2-5 ⭐ 재고 있는 위치를 고르면 위치 · 품목 · LOT · 현재고 · 단위 · 품질 상태 이름이 보인다', async () => {
    const { user } = renderScreen({
      layouts: [withDrawing(STOCK_MARKERS)],
      locations: TREE_ROWS,
      balances: BALANCES,
    });

    await loaded();
    expect(await screen.findByText(t.stock.pickHint)).toBeInTheDocument();

    await user.click(locationButton('Z01-R001'));
    await user.click(
      within(rowOf('Z01-R001')).getByRole('button', { name: wl.locationTable.expand }),
    );
    await user.click(locationButton('Z01-R001-L01'));

    const table = await screen.findByRole('table', {
      name: t.stock.title('Z01-R001-L01 · Z01-R001-L01 위치'),
    });
    expect(table.closest('.layout-stock-scroll')).not.toBeNull();
    const rows = within(table).getAllByRole('row').slice(1);

    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText('Z01-R001-L01')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('ITEM-A')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('ITEM-A 합성 품목')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('LOT-1')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('12 EA')).toBeInTheDocument();
    expect(await within(rows[0] as HTMLElement).findByText('정상')).toBeInTheDocument();
  });

  it('US2-5 ⭐ 랙을 고르면 하위 위치의 줄이 위치 칸과 함께 보이고, 빈 위치는 「재고 없음」이다', async () => {
    const { user } = renderScreen({
      layouts: [withDrawing(STOCK_MARKERS)],
      locations: TREE_ROWS,
      balances: BALANCES,
    });

    await loaded();
    await user.click(await waitFor(() => locationButton('Z01-R001')));

    const rack = await screen.findByRole('table', {
      name: t.stock.title('Z01-R001 · Z01-R001 위치'),
    });
    expect(within(rack).getAllByText('Z01-R001-L01')).toHaveLength(2);

    await user.click(locationButton('SYS-STAGING'));
    expect(await screen.findByText(t.stock.empty)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /재고$/ })).toBeNull();
  });

  it('EC-7 ⭐ 재고를 못 받으면 배치는 보이고 표식은 모두 기본 모양이며 「다시 시도」가 선다', async () => {
    const { user, stockGets } = renderScreen({
      layouts: [withDrawing(STOCK_MARKERS)],
      locations: TREE_ROWS,
      stock: [
        () => jsonResponse({ message: '서버에 문제가 있습니다.' }, { status: 500 }),
        () => jsonResponse({ items: BALANCES, page: { page: 1, size: 200, total: 2 } }),
      ],
    });

    await loaded();

    expect(await screen.findByText(t.stock.loadFailed)).toBeInTheDocument();
    for (const pin of within(board()).getAllByRole('button')) {
      expect(pin).not.toHaveClass('marker-overlay-pin-muted');
    }
    expect(screen.queryByText(t.stock.legendStocked)).toBeNull();

    await user.click(screen.getByRole('button', { name: t.stock.retry }));

    await waitFor(() => {
      expect(within(board()).getByRole('button', { name: pinName('SYS-STAGING') })).toHaveClass(
        'marker-overlay-pin-muted',
      );
    });
    expect(stockGets).toHaveLength(2);
  });

  it('⭐ 재고가 잘렸으면 「재고 일부만 보입니다」가 선다', async () => {
    renderScreen({
      layouts: [withDrawing(STOCK_MARKERS)],
      locations: TREE_ROWS,
      stock: [() => jsonResponse({ items: BALANCES, page: { page: 1, size: 200, total: 9999 } })],
    });

    await loaded();
    expect(await screen.findByText(t.stock.truncated)).toBeInTheDocument();
  });

  it('EC-8 FR-014 ⛔ 편집 창에는 재고 모양 · 범례 · 재고 표가 없다', async () => {
    const { user } = renderScreen({
      layouts: [withDrawing(STOCK_MARKERS)],
      locations: TREE_ROWS,
      balances: BALANCES,
    });

    await loaded();
    await waitFor(() => {
      expect(within(board()).getByRole('button', { name: pinName('SYS-STAGING') })).toHaveClass(
        'marker-overlay-pin-muted',
      );
    });
    await user.click(screen.getByRole('button', { name: t.editor.open }));

    const dialog = await screen.findByRole('dialog', { name: t.editor.title });
    const editorBoard = await within(dialog).findByRole('group', { name: t.map.imageLabel });

    for (const pin of within(editorBoard).getAllByRole('button')) {
      expect(pin).not.toHaveClass('marker-overlay-pin-muted');
    }
    expect(within(dialog).queryByText(t.stock.legendStocked)).toBeNull();
    expect(within(dialog).queryByText(t.stock.pickHint)).toBeNull();
  });

  it('⭐ 저장한 뒤 재고를 다시 읽는다', async () => {
    const { user, stockGets } = renderScreen({
      layouts: [withDrawing(STOCK_MARKERS)],
      locations: TREE_ROWS,
      balances: BALANCES,
    });

    await loaded();
    await waitFor(() => {
      expect(stockGets).toHaveLength(1);
    });
    await user.click(screen.getByRole('button', { name: t.editor.open }));

    const dialog = await screen.findByRole('dialog', { name: t.editor.title });
    await user.click(
      within(within(dialog).getByRole('region', { name: t.panes.locations })).getByRole('button', {
        name: 'SYS-STAGING',
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: t.map.remove }));
    await user.click(within(dialog).getByRole('button', { name: t.map.save }));

    expect(await screen.findByText(t.map.saved)).toBeInTheDocument();
    await waitFor(() => {
      expect(stockGets).toHaveLength(2);
    });
  });
});

describe('W-CO-08 조회 화면 — 구역 · 랙만 배치 (2차)', () => {
  const ROWS_WITH_CELL: LocationSeed[] = [
    ...TREE_ROWS,
    locationSeed(10, 'Z01-R001-L01-C01', { parentLocationId: 9, locationLevelCode: 'CELL' }),
  ];
  const MARKERS = [
    { locationId: 7, x: 0.2, y: 0.2 },
    { locationId: 10, x: 0.6, y: 0.6 },
  ];

  it('US2-2 ⭐ 셀을 고르면 랙 표식이 강조되고 재고 머리에 「도면에서 Z01-R001 안」, 셀 표식은 판에 없다', async () => {
    const { user } = renderScreen({
      layouts: [withDrawing(MARKERS)],
      locations: ROWS_WITH_CELL,
      balances: [stockRow(10, 'ITEM-A', 'LOT-1', 5)],
    });

    await loaded();
    await waitFor(() => locationButton('Z01-R001'));
    expect(within(board()).queryByRole('button', { name: pinName('Z01-R001-L01-C01') })).toBeNull();

    await user.click(
      within(rowOf('Z01-R001')).getByRole('button', { name: wl.locationTable.expand }),
    );
    await user.click(
      within(rowOf('Z01-R001-L01')).getByRole('button', { name: wl.locationTable.expand }),
    );
    await user.click(locationButton('Z01-R001-L01-C01'));

    expect(within(board()).getByRole('button', { name: pinName('Z01-R001') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const heading = screen.getByRole('heading', { name: /Z01-R001-L01-C01/ });
    expect(heading).toHaveTextContent(t.locations.insideOnDrawing('Z01-R001 · Z01-R001 위치'));
    expect(heading).not.toHaveTextContent(t.locations.notOnDrawing);
    expect(
      await screen.findByRole('table', {
        name: t.stock.title('Z01-R001-L01-C01 · Z01-R001-L01-C01 위치'),
      }),
    ).toBeInTheDocument();
  });

  it('US2-2 R2-7 ⭐ 목록 「도면」 칸은 구역 · 랙 줄에만 찍음/아직이고, 층 · 셀 줄은 비어 있다', async () => {
    const { user } = renderScreen({ layouts: [withDrawing(MARKERS)], locations: ROWS_WITH_CELL });

    await loaded();
    await waitFor(() => locationButton('Z01-R001'));
    await user.click(screen.getByRole('button', { name: wl.locationTable.collapseAll }));
    await user.click(screen.getByRole('button', { name: wl.locationTable.expandAll }));

    expect(within(rowOf('Z01-R001')).getByText(PLACED_WORDS.onMap)).toBeInTheDocument();
    expect(within(rowOf('Z01')).getByText(PLACED_WORDS.notOnMap)).toBeInTheDocument();
    for (const code of ['Z01-R001-L01', 'Z01-R001-L01-C01']) {
      expect(within(rowOf(code)).queryByText(PLACED_WORDS.onMap)).toBeNull();
      expect(within(rowOf(code)).queryByText(PLACED_WORDS.notOnMap)).toBeNull();
    }
  });
});

describe('W-CO-08 창고 배치도 — 표식 이름은 별칭(#267)', () => {
  const ALIAS_ROWS: LocationSeed[] = [
    locationSeed(1, 'Z01', { aliasName: 'A구역', isLeaf: false }),
    locationSeed(7, 'Z01-R001', {
      parentLocationId: 1,
      locationLevelCode: 'RACK',
      aliasName: '  A열 1번 랙 ',
    }),
    locationSeed(8, 'Z01-R002', { parentLocationId: 1, locationLevelCode: 'RACK' }),
  ];
  const ALIAS_MARKERS = [
    { locationId: 1, x: 0.5, y: 0.1, width: 0.2, height: 0.05 },
    { locationId: 7, x: 0.5, y: 0.4, width: 0.3, height: 0.1 },
    { locationId: 8, x: 0.5, y: 0.7, width: 0.3, height: 0.1 },
  ];

  it('US2-2 ⭐ 별칭이 있으면 표식에 별칭만 보이고, 접근 이름은 「코드 별칭」이다', async () => {
    renderScreen({ layouts: [withDrawing(ALIAS_MARKERS)], locations: ALIAS_ROWS });

    await loaded();
    const rack = await within(board()).findByRole('button', { name: 'Z01-R001 A열 1번 랙' });
    expect(rack.querySelector('.marker-overlay-pin-label')).toHaveTextContent(/^A열 1번 랙$/);
    const zone = within(board()).getByRole('button', { name: 'Z01 A구역' });
    expect(zone.querySelector('.marker-overlay-pin-label')).toHaveTextContent(/^A구역$/);
  });

  it('US2-3 별칭이 없으면 표식은 위치명이다', async () => {
    renderScreen({ layouts: [withDrawing(ALIAS_MARKERS)], locations: ALIAS_ROWS });

    await loaded();
    const rack = await within(board()).findByRole('button', { name: 'Z01-R002 Z01-R002 위치' });
    expect(rack.querySelector('.marker-overlay-pin-label')).toHaveTextContent(/^Z01-R002 위치$/);
  });
  it('US2-4 별칭이 있으면 고른 위치 · 재고 머리에 「코드 · 별칭」이 보인다', async () => {
    const { user } = renderScreen({
      layouts: [withDrawing(ALIAS_MARKERS)],
      locations: ALIAS_ROWS,
      balances: [],
    });

    await loaded();
    await user.click(locationButton('Z01-R001'));

    expect(
      await screen.findByRole('heading', {
        name: new RegExp(t.stock.title('Z01-R001 · A열 1번 랙')),
      }),
    ).toBeInTheDocument();
  });
});
