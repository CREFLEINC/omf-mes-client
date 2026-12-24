import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  BLOB_URL,
  board,
  contentPath,
  loaded,
  locationButton,
  OLD_ATTACHMENT_ID,
  pathOf,
  renderScreen,
  stubBoardRect,
  stubObjectUrls,
  t,
  WAREHOUSE_LABEL,
  withDrawing,
  pinName,
} from './test-harness';

stubObjectUrls();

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
});
