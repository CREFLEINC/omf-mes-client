import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { DEFAULT_MARKER_SHAPE } from './layout-draft';
import {
  attachmentBody,
  board,
  conflictResponse,
  deferred,
  fileInput,
  layoutResponse,
  loaded,
  locationSeed,
  type LocationSeed,
  locationButton,
  locationTable,
  NEW_ATTACHMENT_ID,
  OLD_ATTACHMENT_ID,
  pngFile,
  renderEditor,
  renderScreen,
  rowOf,
  SERVER_MARKER_SHAPE,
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

describe('W-CO-08 창고 배치도 — 위치 계층', () => {
  it('⭐ 펼친 하위를 고르면 도면에 찍을 대상이 된다 — 펼치기 단추는 고르지 않는다', async () => {
    const { user, puts } = renderEditor({ layouts: [withDrawing([])], locations: TREE_ROWS });

    await loaded();
    await screen.findByText('Z01-R001');

    await user.click(within(rowOf('Z01')).getByRole('button', { name: wl.locationTable.collapse }));
    expect(within(locationTable()).queryByText('Z01-R001')).toBeNull();
    await user.click(within(rowOf('Z01')).getByRole('button', { name: wl.locationTable.expand }));
    expect(locationButton('Z01')).not.toHaveAttribute('aria-current');

    await user.click(locationButton('Z01-R001'));
    expect(locationButton('Z01-R001')).toHaveAttribute('aria-current', 'true');

    stubBoardRect(board());
    fireEvent.click(board(), { clientX: 140, clientY: 80 });

    expect(within(rowOf('Z01-R001')).getByText(t.locations.onMap)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.map.save }));
    await waitFor(() => {
      expect(puts).toHaveLength(1);
    });
    expect(puts[0]?.body.markers).toEqual([
      { locationId: 7, x: 0.5, y: 0.5, ...DEFAULT_MARKER_SHAPE },
    ]);
  });
});

describe('W-CO-08 창고 배치도 — 표식 크기 · 회전', () => {
  const shapeGroup = (): HTMLElement => screen.getByRole('group', { name: t.map.shape });

  it('⭐ 크기 · 회전을 바꾸면 저장 본문에 실린다', async () => {
    const { user, puts } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    await user.click(locationButton('SYN-LOC-07'));

    const width = within(shapeGroup()).getByLabelText(t.map.width);
    const rotation = within(shapeGroup()).getByLabelText(t.map.rotation);
    await user.clear(width);
    await user.type(width, '24');
    await user.clear(rotation);
    await user.type(rotation, '370');

    await user.click(screen.getByRole('button', { name: t.map.save }));
    await waitFor(() => {
      expect(puts).toHaveLength(1);
    });
    expect(puts[0]?.body.markers).toEqual([
      {
        locationId: 7,
        x: 0.1,
        y: 0.2,
        width: 0.24,
        height: SERVER_MARKER_SHAPE.height,
        rotation: 10,
      },
    ]);
  });
});

describe('W-CO-08 창고 배치도 — 도면 올리기', () => {
  it('⭐ 첫 도면은 확인 없이 올리기 → 저장으로 이어진다', async () => {
    const { user, uploads, puts } = renderEditor({ layouts: [withoutDrawing()] });

    await loaded();
    expect(screen.getByText(t.map.noDrawing)).toBeInTheDocument();

    await user.upload(fileInput(), pngFile());

    expect(screen.queryByText(t.map.replaceDrawingTitle)).toBeNull();

    expect(await screen.findByText(t.map.drawingReplaced)).toBeInTheDocument();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toContain('name="targetTypeCode"');
    expect(puts).toHaveLength(1);
    expect(puts[0]?.body.drawingAttachmentId).toBe(NEW_ATTACHMENT_ID);
  });

  it('⚠ 이미 도면이 있으면 확인을 받는다 — 취소하면 아무 요청도 나가지 않는다', async () => {
    const { user, uploads, puts } = renderEditor({
      layouts: [
        withDrawing([
          { locationId: 7, x: 0.1, y: 0.2 },
          { locationId: 8, x: 0.3, y: 0.4 },
        ]),
      ],
    });

    await loaded();
    await user.upload(fileInput(), pngFile());

    const dialog = await screen.findByRole('dialog', { name: t.map.replaceDrawingTitle });
    expect(within(dialog).getByText('layout.png')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: t.map.cancel }));

    await waitFor(() => {
      expect(screen.queryByText(t.map.replaceDrawingTitle)).toBeNull();
    });
    expect(uploads).toHaveLength(0);
    expect(puts).toHaveLength(0);
  });

  it('⭐ 확인하면 올리기 → 저장 두 호출이 그 차례로 나간다', async () => {
    const { user, uploads, puts } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    await user.upload(fileInput(), pngFile());

    await user.click(await screen.findByRole('button', { name: t.map.confirm }));

    expect(await screen.findByText(t.map.drawingReplaced)).toBeInTheDocument();
    expect(uploads).toHaveLength(1);
    expect(puts).toHaveLength(1);
    expect(puts[0]?.headers.get('If-Match')).toBe('"7"');
    expect(puts[0]?.body.drawingAttachmentId).toBe(NEW_ATTACHMENT_ID);
  });
});

describe('W-CO-08 창고 배치도 — 실패가 서는 자리', () => {
  it('⛔ 점만 고치는 저장의 400 필드 오류도 배너에 선다', async () => {
    const { user, puts } = renderEditor({
      layouts: [withDrawing()],
      puts: [
        () =>
          jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'drawingAttachmentId',
                  code: 'NOT_FOUND',
                  message: '없는 첨부입니다.',
                },
              ],
            },
            { status: 400 },
          ),
      ],
    });

    await loaded();

    await user.click(locationButton('SYN-LOC-07'));
    await user.click(screen.getByRole('button', { name: t.map.remove }));
    await user.click(screen.getByRole('button', { name: t.map.save }));

    await waitFor(() => {
      expect(puts).toHaveLength(1);
    });

    expect(
      within(await screen.findByRole('alert')).getByText('없는 첨부입니다.'),
    ).toBeInTheDocument();
  });

  it('⛔ 저장 409(그사이 도면이 바뀜)는 「덮는다」고 말하는 버튼과 사유를 낸다', async () => {
    const { user, uploads, puts } = renderEditor({
      layouts: [
        withoutDrawing(),
        { etag: '"9"', drawingAttachmentId: 777, markers: [{ locationId: 7, x: 0.1, y: 0.2 }] },
      ],
      puts: [
        conflictResponse,
        () =>
          layoutResponse({
            etag: '"10"',
            drawingAttachmentId: NEW_ATTACHMENT_ID,
            markers: [{ locationId: 7, x: 0.1, y: 0.2 }],
          }),
      ],
    });

    await loaded();
    await user.upload(fileInput(), pngFile());

    const banner = await screen.findByRole('alert');

    expect(within(banner).getByText(messages.conflict.user)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
    const overwrite = screen.getByRole('button', { name: t.map.overwriteDrawing });

    expect(overwrite).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.map.retrySaveDrawing })).toBeNull();
    expect(puts).toHaveLength(1);

    await user.click(overwrite);

    expect(await screen.findByText(t.map.drawingReplaced)).toBeInTheDocument();
    expect(puts).toHaveLength(2);
    expect(uploads).toHaveLength(1);
  });

  it('⭐ 통신이 끊겨 저장만 실패했으면 「저장 다시 시도」 그대로다', async () => {
    const { user, uploads, puts } = renderEditor({
      layouts: [withoutDrawing()],
      puts: [
        () => {
          throw new Error('연결이 끊겼습니다');
        },
        () =>
          layoutResponse({
            etag: '"8"',
            drawingAttachmentId: NEW_ATTACHMENT_ID,
            markers: [{ locationId: 7, x: 0.1, y: 0.2 }],
          }),
      ],
    });

    await loaded();
    await user.upload(fileInput(), pngFile());

    const retry = await screen.findByRole('button', { name: t.map.retrySaveDrawing });

    expect(screen.queryByRole('button', { name: t.map.overwriteDrawing })).toBeNull();

    await user.click(retry);

    expect(await screen.findByText(t.map.drawingReplaced)).toBeInTheDocument();
    expect(puts).toHaveLength(2);
    expect(uploads).toHaveLength(1);
  });
});

describe('W-CO-08 창고 배치도 — 점만 고치는 저장', () => {
  it('⛔ 점만 고쳐 저장해도 본문에 기존 도면 id 가 실린다', async () => {
    const { user, puts } = renderEditor({
      layouts: [
        withDrawing([
          { locationId: 7, x: 0.1, y: 0.2 },
          { locationId: 8, x: 0.3, y: 0.4 },
        ]),
      ],
    });

    await loaded();

    await user.click(locationButton('SYN-LOC-07'));
    await user.click(screen.getByRole('button', { name: t.map.remove }));
    await user.click(screen.getByRole('button', { name: t.map.save }));

    await waitFor(() => {
      expect(puts).toHaveLength(1);
    });
    expect(puts[0]?.body.drawingAttachmentId).toBe(OLD_ATTACHMENT_ID);
    expect(puts[0]?.body.markers.map((marker) => marker.locationId)).toEqual([8]);
  });
});

const editorDialog = (): HTMLElement => screen.getByRole('dialog', { name: t.editor.title });

const openEditor = async (user: ReturnType<typeof renderScreen>['user']): Promise<HTMLElement> => {
  await loaded();
  await user.click(screen.getByRole('button', { name: t.editor.open }));

  const dialog = await screen.findByRole('dialog', { name: t.editor.title });

  await within(dialog).findByRole('group', { name: t.map.imageLabel });
  return dialog;
};

const closeButton = (dialog: HTMLElement): HTMLElement | null =>
  dialog.querySelector<HTMLElement>('header button');

const pressEscape = (dialog: HTMLElement): void => {
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
};

const discardDialog = (): HTMLElement | null =>
  screen.queryByRole('dialog', { name: messages.common.unsavedLeave.title });

describe('W-CO-08 편집 창 — 열기 · 찍기 · 저장 (US1)', () => {
  it('US1-3 ⭐ 저장하면 배치 전체 + 도면 id 를 보내고, 창이 닫히고 조회 화면에 「저장했습니다」가 선다', async () => {
    const { user, puts, layoutGets } = renderScreen({
      layouts: [
        withDrawing(),
        withDrawing([
          { locationId: 7, x: 0.1, y: 0.2 },
          { locationId: 8, x: 0.5, y: 0.5 },
        ]),
      ],
    });

    const dialog = await openEditor(user);
    const editorBoard = within(dialog).getByRole('group', { name: t.map.imageLabel });

    await user.click(
      within(within(dialog).getByRole('region', { name: t.panes.locations })).getByRole('button', {
        name: 'SYN-LOC-08',
      }),
    );
    stubBoardRect(editorBoard);
    fireEvent.click(editorBoard, { clientX: 140, clientY: 80 });
    const readsBeforeSave = layoutGets.length;

    await user.click(within(dialog).getByRole('button', { name: t.map.save }));

    await waitFor(() => {
      expect(puts).toHaveLength(1);
    });
    expect(puts[0]?.body.drawingAttachmentId).toBe(OLD_ATTACHMENT_ID);
    expect(puts[0]?.body.markers.map((marker) => marker.locationId)).toEqual([7, 8]);

    expect(await screen.findByText(t.map.saved)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.editor.title })).toBeNull();
    });
    await waitFor(() => {
      expect(layoutGets.length).toBeGreaterThan(readsBeforeSave);
    });
    expect(
      await within(board()).findByRole('button', { name: pinName('SYN-LOC-08') }),
    ).toHaveAccessibleDescription(t.map.markerPosition(50, 50));
  });

  it('US1-4 ⭐ 도면이 있으면 확인을 거쳐 바꾸고, 창은 열린 채 「도면을 바꿨습니다」가 보인다', async () => {
    const { user, uploads, puts, onClose, onSaved } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    await user.upload(fileInput(), pngFile());
    await user.click(await screen.findByRole('button', { name: t.map.confirm }));

    expect(await screen.findByText(t.map.drawingReplaced)).toBeInTheDocument();
    expect(uploads).toHaveLength(1);
    expect(puts).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(editorDialog()).toBeInTheDocument();
  });
});

describe('W-CO-08 편집 창 — 닫기 보호 · 충돌 (US3)', () => {
  const makeChange = async (user: ReturnType<typeof renderEditor>['user']): Promise<void> => {
    await loaded();
    await user.click(locationButton('SYN-LOC-07'));
    await user.click(screen.getByRole('button', { name: t.map.remove }));
    expect(within(board()).queryByRole('button', { name: pinName('SYN-LOC-07') })).toBeNull();
  };

  it('US3-1 SC-004 ⭐ 변경이 있으면 X · ESC · [취소] 마다 묻고, [계속 편집]이면 변경이 남는다', async () => {
    const { user, onClose } = renderEditor({ layouts: [withDrawing()] });

    await makeChange(user);

    const ways: [string, () => Promise<void> | void][] = [
      [
        'X',
        async () => {
          const x = closeButton(editorDialog());
          if (x === null) throw new Error('X 가 없습니다.');
          await user.click(x);
        },
      ],
      ['ESC', () => pressEscape(editorDialog())],
      [
        '취소',
        async () => {
          await user.click(within(editorDialog()).getByRole('button', { name: t.editor.cancel }));
        },
      ],
    ];

    for (const [way, close] of ways) {
      await close();
      const confirm = await screen.findByRole('dialog', {
        name: messages.common.unsavedLeave.title,
      });
      expect(within(confirm).getByText(messages.common.unsavedLeave.body), way).toBeInTheDocument();

      await user.click(
        within(confirm).getByRole('button', { name: messages.common.unsavedLeave.keep }),
      );
      await waitFor(() => {
        expect(discardDialog(), way).toBeNull();
      });
      expect(onClose, way).not.toHaveBeenCalled();
      expect(
        within(board()).queryByRole('button', { name: pinName('SYN-LOC-07') }),
        way,
      ).toBeNull();
    }
  });

  it('US3-1 SC-004 ⭐ [버리고 닫기]면 닫히고 저장 요청은 없다', async () => {
    const { user, onClose, puts } = renderEditor({ layouts: [withDrawing()] });

    await makeChange(user);
    pressEscape(editorDialog());
    await user.click(
      within(
        await screen.findByRole('dialog', { name: messages.common.unsavedLeave.title }),
      ).getByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(puts).toHaveLength(0);
  });

  it('US3-1 SC-004 버리고 닫으면 조회 화면은 저장된 배치 그대로다', async () => {
    const { user, puts } = renderScreen({ layouts: [withDrawing()] });

    const dialog = await openEditor(user);
    await user.click(
      within(within(dialog).getByRole('region', { name: t.panes.locations })).getByRole('button', {
        name: 'SYN-LOC-07',
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: t.map.remove }));
    await user.click(within(dialog).getByRole('button', { name: t.editor.cancel }));
    await user.click(
      within(
        await screen.findByRole('dialog', { name: messages.common.unsavedLeave.title }),
      ).getByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.editor.title })).toBeNull();
    });
    expect(
      within(board()).getByRole('button', { name: pinName('SYN-LOC-07') }),
    ).toBeInTheDocument();
    expect(puts).toHaveLength(0);
  });

  it('US3-2 ⭐ 변경이 없으면 묻지 않고 닫힌다', async () => {
    const { user, onClose } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    const x = closeButton(editorDialog());
    if (x === null) throw new Error('X 가 없습니다.');
    await user.click(x);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(discardDialog()).toBeNull();
  });

  it('US3-3 SC-005 ⭐ 저장 409 면 창 안에 충돌 띠가 서고 변경이 남는다 — 「최신 불러오기」를 눌러야 서버 배치로 바뀐다', async () => {
    const { user, puts, onSaved } = renderEditor({
      layouts: [
        withDrawing(),
        {
          etag: '"9"',
          drawingAttachmentId: OLD_ATTACHMENT_ID,
          markers: [
            { locationId: 7, x: 0.1, y: 0.2 },
            { locationId: 8, x: 0.3, y: 0.4 },
          ],
        },
      ],
      puts: [conflictResponse],
    });

    await makeChange(user);
    await user.click(screen.getByRole('button', { name: t.map.save }));

    const banner = await screen.findByRole('alert');
    expect(within(banner).getByText(messages.conflict.user)).toBeInTheDocument();
    expect(puts).toHaveLength(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(within(board()).queryByRole('button', { name: pinName('SYN-LOC-07') })).toBeNull();
    expect(screen.getByRole('button', { name: t.map.save })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));

    expect(
      await within(board()).findByRole('button', { name: pinName('SYN-LOC-08') }),
    ).toBeInTheDocument();
    expect(
      within(board()).getByRole('button', { name: pinName('SYN-LOC-07') }),
    ).toBeInTheDocument();
  });

  it('EC-2 ⛔ 도면을 올리는 동안은 X 가 없고 ESC · [취소]로 닫히지 않는다(FR-009)', async () => {
    const upload = deferred();
    const { user, onClose } = renderEditor({
      layouts: [withoutDrawing()],
      upload: () => upload.promise,
    });

    await loaded();
    await user.upload(fileInput(), pngFile());
    await screen.findByRole('button', { name: t.map.uploadingLabel });

    expect(closeButton(editorDialog())).toBeNull();
    expect(within(editorDialog()).getByRole('button', { name: t.editor.cancel })).toBeDisabled();
    pressEscape(editorDialog());
    expect(onClose).not.toHaveBeenCalled();
    expect(discardDialog()).toBeNull();

    await act(async () => {
      upload.settle(jsonResponse(attachmentBody(NEW_ATTACHMENT_ID), { status: 201 }));
      await upload.promise;
    });

    await waitFor(() => {
      expect(closeButton(editorDialog())).not.toBeNull();
    });
  });

  it('⛔ 창 바깥(스크림)을 눌러도 닫히지 않는다(plan 확인할 것 3)', async () => {
    const { onClose } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    fireEvent.click(editorDialog());

    expect(onClose).not.toHaveBeenCalled();
    expect(editorDialog()).toBeInTheDocument();
  });
});

describe('W-CO-08 편집 창 — 구역 · 랙만 배치 (2차)', () => {
  const ROWS_WITH_CELL: LocationSeed[] = [
    ...TREE_ROWS,
    locationSeed(10, 'Z01-R001-L01-C01', { parentLocationId: 9, locationLevelCode: 'CELL' }),
  ];
  const LEGACY_LAYOUT = withDrawing([
    { locationId: 7, x: 0.2, y: 0.2 },
    { locationId: 9, x: 0.4, y: 0.4 },
    { locationId: 10, x: 0.6, y: 0.6 },
    { locationId: 77, x: 0.8, y: 0.8 },
  ]);

  it('US1-6 ⭐ 층 · 셀 표식은 그리지 않고 수를 알리며, 바로 [취소]하면 묻지 않고 닫힌다(변경 아님)', async () => {
    const { user, onClose, puts } = renderEditor({
      layouts: [LEGACY_LAYOUT],
      locations: ROWS_WITH_CELL,
    });

    await loaded();
    expect(await screen.findByText(t.editor.legacyMarkers(2))).toBeInTheDocument();
    await waitFor(() => {
      expect(within(board()).queryByRole('button', { name: pinName('Z01-R001-L01') })).toBeNull();
    });
    expect(within(board()).queryByRole('button', { name: pinName('Z01-R001-L01-C01') })).toBeNull();
    expect(within(board()).getByRole('button', { name: pinName('Z01-R001') })).toBeInTheDocument();
    expect(
      within(board()).getByRole('button', { name: t.locations.unknown(77) }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.map.save })).toBeDisabled();

    await user.click(within(editorDialog()).getByRole('button', { name: t.editor.cancel }));

    expect(discardDialog()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(puts).toHaveLength(0);
  });

  it('US1-6 SC-009 ⭐ 랙 표식 하나를 고쳐 저장하면 본문에 층 · 셀 id 가 없다', async () => {
    const { user, puts } = renderEditor({ layouts: [LEGACY_LAYOUT], locations: ROWS_WITH_CELL });

    await loaded();
    await screen.findByText(t.editor.legacyMarkers(2));
    await user.click(locationButton('Z01-R001'));

    const width = within(screen.getByRole('group', { name: t.map.shape })).getByLabelText(
      t.map.width,
    );
    await user.clear(width);
    await user.type(width, '20');
    await user.click(screen.getByRole('button', { name: t.map.save }));

    await waitFor(() => {
      expect(puts).toHaveLength(1);
    });
    expect(puts[0]?.body.markers.map((marker) => marker.locationId)).toEqual([7, 77]);
    expect(puts[0]?.body.markers[0]?.width).toBe(0.2);
  });
});
