import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { DEFAULT_MARKER_SHAPE } from './layout-draft';
import { PLACED_WORDS } from './location-list';
import {
  attachmentBody,
  BLOB_URL,
  board,
  busyOverlay,
  conflictResponse,
  deferred,
  fileInput,
  hasBusyOverlay,
  hugePngFile,
  layoutResponse,
  loaded,
  locationSeed,
  type LocationSeed,
  locationButton,
  locationTable,
  NEW_ATTACHMENT_ID,
  OLD_ATTACHMENT_ID,
  PNG_BYTES,
  pngFile,
  renderEditor,
  renderScreen,
  rowOf,
  SERVER_MARKER_SHAPE,
  stubBoardRect,
  stubObjectUrls,
  t,
  TREE_ROWS,
  uploadButton,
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

    expect(within(rowOf('Z01-R001')).getByText(PLACED_WORDS.onMap)).toBeInTheDocument();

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

  it('⭐ 서버 기본 크기 · 회전을 그대로 보인다', async () => {
    const { user } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    await user.click(locationButton('SYN-LOC-07'));

    expect(within(shapeGroup()).getByLabelText(t.map.width)).toHaveValue(5);
    expect(within(shapeGroup()).getByLabelText(t.map.height)).toHaveValue(5);
    expect(within(shapeGroup()).getByLabelText(t.map.rotation)).toHaveValue(0);
  });

  it('응답의 크기 · 회전을 그대로 보인다 — 판의 표식도 그 크기로 돈다', async () => {
    const { user } = renderEditor({
      layouts: [
        withDrawing([{ locationId: 7, x: 0.4, y: 0.5, width: 0.2, height: 0.1, rotation: 30 }]),
      ],
    });

    await loaded();
    await user.click(locationButton('SYN-LOC-07'));

    expect(within(shapeGroup()).getByLabelText(t.map.width)).toHaveValue(20);
    expect(within(shapeGroup()).getByLabelText(t.map.rotation)).toHaveValue(30);

    const marker = within(board()).getByRole('button', { name: pinName('SYN-LOC-07') });
    expect(marker.style.width).toBe('20%');
    expect(marker.style.transform).toContain('rotate(30deg)');
  });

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

  it('표식이 없는 위치를 고르면 크기 · 회전 칸이 없다', async () => {
    const { user } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    await user.click(locationButton('SYN-LOC-08'));

    expect(screen.queryByRole('group', { name: t.map.shape })).toBeNull();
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

  it('⛔ 저장하지 않은 점 변경이 있으면 올리기를 막는다(사유 문장 없음)', async () => {
    const { user, uploads } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    expect(uploadButton()).toBeEnabled();

    await user.click(locationButton('SYN-LOC-07'));
    await user.click(screen.getByRole('button', { name: t.map.remove }));

    await waitFor(() => {
      expect(uploadButton()).toBeDisabled();
    });
    expect(screen.queryByText('저장하지 않은 표식 변경이 있습니다.')).not.toBeInTheDocument();

    await user.upload(fileInput(), pngFile());
    expect(uploads).toHaveLength(0);
  });

  it('⛔ 형식·크기는 요청 전에 화면이 거른다', async () => {
    const { user, uploads } = renderEditor({ layouts: [withoutDrawing()] });

    await loaded();

    const anyFileUser = userEvent.setup({ applyAccept: false });

    await anyFileUser.upload(
      fileInput(),
      new File([PNG_BYTES], 'layout.webp', { type: 'image/webp' }),
    );

    expect(await screen.findByText(t.map.fileTypeRejected)).toBeInTheDocument();
    expect(uploads).toHaveLength(0);

    await user.upload(fileInput(), hugePngFile());

    expect(await screen.findByText(t.map.fileTooLarge)).toBeInTheDocument();
    expect(uploads).toHaveLength(0);
  });
});

describe('W-CO-08 창고 배치도 — 올리는 동안', () => {
  it('⭐ 단계가 버튼과 판 양쪽에서 보이고, 도는 동안 조작이 잠긴다', async () => {
    const upload = deferred();
    const put = deferred();
    const { user } = renderEditor({
      layouts: [withDrawing()],
      upload: () => upload.promise,
      puts: [() => put.promise],
    });

    await loaded();
    expect(board()).toBeInTheDocument();
    stubBoardRect(board());

    await user.click(locationButton('SYN-LOC-08'));

    await user.upload(fileInput(), pngFile());
    await user.click(await screen.findByRole('button', { name: t.map.confirm }));

    const uploading = await screen.findByRole('button', { name: t.map.uploadingLabel });

    expect(uploading).toHaveAttribute('aria-busy', 'true');
    expect(uploading).toBeDisabled();
    expect(within(busyOverlay()).getByText(t.map.uploadingLabel)).toBeInTheDocument();
    expect(busyOverlay()).toHaveAttribute('role', 'status');
    const progressBar = within(busyOverlay()).getByRole('progressbar', { hidden: true });

    expect(progressBar).toHaveAttribute('aria-hidden', 'true');
    expect(progressBar).not.toHaveAttribute('aria-label');
    expect(board()).toHaveAccessibleDescription(t.map.boardLocked);

    const pinsWhileUploading = within(board()).getAllByRole('button').length;

    fireEvent.click(board(), { clientX: 100, clientY: 50 });
    expect(within(board()).getAllByRole('button')).toHaveLength(pinsWhileUploading);
    expect(screen.getByRole('button', { name: t.map.save })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: t.locations.includeInactive })).toBeDisabled();

    await act(async () => {
      upload.settle(jsonResponse(attachmentBody(NEW_ATTACHMENT_ID), { status: 201 }));
      await upload.promise;
    });

    await screen.findByRole('button', { name: t.map.savingDrawingLabel });
    expect(within(busyOverlay()).getByText(t.map.savingDrawingLabel)).toBeInTheDocument();
    expect(board()).toHaveAccessibleDescription(t.map.boardLocked);

    const pinsWhileSaving = within(board()).getAllByRole('button').length;

    fireEvent.click(board(), { clientX: 100, clientY: 50 });
    expect(within(board()).getAllByRole('button')).toHaveLength(pinsWhileSaving);

    await act(async () => {
      put.settle(
        layoutResponse({
          etag: '"8"',
          drawingAttachmentId: NEW_ATTACHMENT_ID,
          markers: [{ locationId: 7, x: 0.1, y: 0.2 }],
        }),
      );
      await put.promise;
    });

    await waitFor(() => {
      expect(uploadButton()).toBeEnabled();
    });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(hasBusyOverlay()).toBe(false);
    expect(board()).toBeInTheDocument();
    expect(board()).not.toHaveAccessibleDescription();

    stubBoardRect(board());
    await user.click(locationButton('SYN-LOC-08'));

    const pinsBeforeUnlocked = within(board()).getAllByRole('button').length;

    fireEvent.click(board(), { clientX: 100, clientY: 50 });
    expect(within(board()).getAllByRole('button')).toHaveLength(pinsBeforeUnlocked + 1);
    expect(
      within(board()).getByRole('button', { name: pinName('SYN-LOC-08') }),
    ).toHaveAccessibleDescription(t.map.markerPosition(30, 20));
  });

  it('⭐ 위치가 0건인 창고에서도 가림막이 제 단계를 말한다', async () => {
    const upload = deferred();
    const { user } = renderEditor({
      layouts: [withoutDrawing([])],
      locations: [],
      upload: () => upload.promise,
    });

    await loaded();
    expect(screen.getByText(t.locations.emptyTitle)).toBeInTheDocument();

    await user.upload(fileInput(), pngFile());

    await screen.findByRole('button', { name: t.map.uploadingLabel });

    expect(screen.getAllByRole('status').length).toBeGreaterThan(1);
    expect(within(busyOverlay()).getByText(t.map.uploadingLabel)).toBeInTheDocument();

    await act(async () => {
      upload.settle(jsonResponse(attachmentBody(NEW_ATTACHMENT_ID), { status: 201 }));
      await upload.promise;
    });

    await waitFor(() => {
      expect(uploadButton()).toBeEnabled();
    });
    expect(hasBusyOverlay()).toBe(false);
  });

  it('⭐ 저장이 실패해도 잠금은 풀린다 — 실패한 채로 굳지 않는다', async () => {
    const { user } = renderEditor({
      layouts: [withoutDrawing()],
      puts: [() => jsonResponse({ message: '서버에 문제가 있습니다.' }, { status: 500 })],
    });

    await loaded();
    await user.upload(fileInput(), pngFile());

    await waitFor(() => {
      expect(uploadButton()).toBeEnabled();
    });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(board()).toBeInTheDocument();
    expect(
      within(screen.getByRole('alert')).getByText(/서버에 문제가 있습니다/),
    ).toBeInTheDocument();
  });
});

describe('W-CO-08 창고 배치도 — 실패가 서는 자리', () => {
  it('⛔ 413·400 `file` 은 올리기 자리 문구로 선다 — 배너는 서지 않는다', async () => {
    const tooLarge = renderEditor({
      layouts: [withoutDrawing()],
      upload: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'file',
                code: 'TOO_LARGE',
                message: '파일이 너무 큽니다(10MB 초과).',
              },
            ],
          },
          { status: 413 },
        ),
    });

    await loaded();
    await tooLarge.user.upload(fileInput(), pngFile());

    expect(await screen.findByText('파일이 너무 큽니다(10MB 초과).')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();

    tooLarge.unmount();

    const badFile = renderEditor({
      layouts: [withoutDrawing()],
      upload: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'file',
                code: 'INVALID_IMAGE',
                message: 'PNG·JPEG만 올릴 수 있습니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await loaded();
    await badFile.user.upload(fileInput(), pngFile());

    expect(await screen.findByText('PNG·JPEG만 올릴 수 있습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(uploadButton()).toBeEnabled();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(hasBusyOverlay()).toBe(false);
  });

  it('⛔ 새 파일을 고르면 직전 파일의 서버 오류가 남지 않는다', async () => {
    const { user } = renderEditor({
      layouts: [withoutDrawing()],
      upload: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'file',
                code: 'INVALID_IMAGE',
                message: 'PNG·JPEG만 올릴 수 있습니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await loaded();
    await user.upload(fileInput(), pngFile());

    expect(await screen.findByText('PNG·JPEG만 올릴 수 있습니다.')).toBeInTheDocument();

    const anyFileUser = userEvent.setup({ applyAccept: false });

    await anyFileUser.upload(
      fileInput(),
      new File([PNG_BYTES], 'layout.webp', { type: 'image/webp' }),
    );

    expect(await screen.findByText(t.map.fileTypeRejected)).toBeInTheDocument();
    expect(screen.queryByText('PNG·JPEG만 올릴 수 있습니다.')).toBeNull();
  });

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

  it('⛔ 「아직 열지 않았다」는 잠금 문구가 화면에 남아 있지 않다', async () => {
    renderEditor({ layouts: [withDrawing()] });

    await loaded();

    expect(screen.queryByText(/아직 열지 않았습니다/)).toBeNull();
    expect(uploadButton()).toBeEnabled();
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
  it('US1-1 ⭐ [수정]을 누르면 화면 크기 편집 창에 위치 목록 · 도면 · 지금 표식이 그대로 보인다', async () => {
    const { user } = renderScreen({ layouts: [withDrawing()] });

    const dialog = await openEditor(user);

    expect(dialog).toHaveClass('layout-editor-dialog');
    expect(
      within(within(dialog).getByRole('region', { name: t.panes.locations })).getByRole('button', {
        name: 'SYN-LOC-08',
      }),
    ).toBeInTheDocument();
    expect(await within(dialog).findByRole('img', { name: t.map.imageLabel })).toHaveAttribute(
      'src',
      BLOB_URL,
    );
    const marker = within(within(dialog).getByRole('group', { name: t.map.imageLabel })).getByRole(
      'button',
      { name: pinName('SYN-LOC-07') },
    );
    expect(marker).toHaveAccessibleDescription(t.map.markerPosition(10, 20));
    expect(marker).not.toHaveClass('marker-overlay-pin-muted');
  });

  it('US1-2 ⭐ 위치를 고르고 판을 누르면 표식이 생기고 목록이 「찍음」이 된다', async () => {
    const { user } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    expect(within(rowOf('SYN-LOC-08')).getByText(PLACED_WORDS.notOnMap)).toBeInTheDocument();

    await user.click(locationButton('SYN-LOC-08'));
    stubBoardRect(board());
    fireEvent.click(board(), { clientX: 140, clientY: 80 });

    expect(
      within(board()).getByRole('button', { name: pinName('SYN-LOC-08') }),
    ).toBeInTheDocument();
    expect(within(rowOf('SYN-LOC-08')).getByText(PLACED_WORDS.onMap)).toBeInTheDocument();
  });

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

  it('US1-5 ⭐ 도면이 없어도 찍을 수 있고 도면을 올릴 수 있다', async () => {
    const { user, uploads } = renderEditor({ layouts: [withoutDrawing([])] });

    await loaded();
    expect(within(board()).getByText(t.map.noDrawing)).toBeInTheDocument();

    await user.click(locationButton('SYN-LOC-07'));
    stubBoardRect(board());
    fireEvent.click(board(), { clientX: 140, clientY: 80 });
    expect(
      within(board()).getByRole('button', { name: pinName('SYN-LOC-07') }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.map.reset }));
    await user.upload(fileInput(), pngFile());

    expect(await screen.findByText(t.map.drawingReplaced)).toBeInTheDocument();
    expect(uploads).toHaveLength(1);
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

  it('US1-2 ⭐ 목록에 층 · 셀 행이 없다 — 구역 · 랙 · 서버가 만든 자리만 보이고 랙에는 펼칠 하위가 없다', async () => {
    const { user } = renderEditor({ layouts: [withDrawing([])], locations: ROWS_WITH_CELL });

    await loaded();
    await screen.findByText('Z01-R001');
    await user.click(
      within(locationTable()).getByRole('button', { name: wl.locationTable.collapseAll }),
    );
    await user.click(
      within(locationTable()).getByRole('button', { name: wl.locationTable.expandAll }),
    );

    expect(locationButton('Z01')).toBeInTheDocument();
    expect(locationButton('SYS-STAGING')).toBeInTheDocument();
    expect(within(locationTable()).queryByText('Z01-R001-L01')).toBeNull();
    expect(within(locationTable()).queryByText('Z01-R001-L01-C01')).toBeNull();
    expect(
      within(rowOf('Z01-R001')).queryByRole('button', { name: wl.locationTable.expand }),
    ).toBeNull();
  });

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

describe('W-CO-08 편집 창 — 반응 (2차 · FR-017)', () => {
  it('US1-7 ⭐ 열자마자 창 제목 · 목록이 보이고 판 자리에 「배치를 그리는 중」이 섰다가, 판을 그리고 맞추면 걷힌다', async () => {
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const caf = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);

    try {
      renderEditor({ layouts: [withDrawing()] });

      expect(await screen.findByRole('dialog', { name: t.editor.title })).toBeInTheDocument();
      expect(await screen.findByText(t.editor.drawingBoard)).toBeInTheDocument();
      expect(await screen.findByText('SYN-LOC-08')).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: t.map.imageLabel })).toBeNull();

      act(() => {
        for (const frame of frames.splice(0)) frame(0);
      });

      expect(board()).toBeInTheDocument();
      expect(screen.queryByText(t.editor.drawingBoard)).toBeNull();
    } finally {
      raf.mockRestore();
      caf.mockRestore();
    }
  });
});

describe('W-CO-08 편집 창 — 도구 막대 · 속성 판 (안 A)', () => {
  const props = (): HTMLElement => screen.getByRole('region', { name: t.editor.props });

  it('놓으면 진행이 늘고, 다음 놓지 않은 위치가 저절로 골라져 속성 판에 보인다', async () => {
    const { user } = renderEditor({ layouts: [withDrawing([])] });

    await loaded();
    expect(screen.getByText(t.editor.progress(0, 2))).toBeInTheDocument();
    expect(within(props()).getByText(t.editor.propsEmpty)).toBeInTheDocument();

    await user.click(locationButton('SYN-LOC-07'));
    stubBoardRect(board());
    fireEvent.click(board(), { clientX: 140, clientY: 80 });

    expect(screen.getByText(t.editor.progress(1, 2))).toBeInTheDocument();
    expect(locationButton('SYN-LOC-08')).toHaveAttribute('aria-current', 'true');
    expect(within(props()).getByText('합성 위치 나')).toBeInTheDocument();
    expect(within(props()).getByText(t.editor.propsNotPlaced)).toBeInTheDocument();
  });

  it('「놓은 뒤 다음 위치 고르기」를 끄면 놓은 위치가 그대로 골라져 있고 크기 칸이 보인다', async () => {
    const { user } = renderEditor({ layouts: [withDrawing([])] });

    await loaded();
    await user.click(screen.getByRole('checkbox', { name: t.editor.autoNext }));
    await user.click(locationButton('SYN-LOC-07'));
    stubBoardRect(board());
    fireEvent.click(board(), { clientX: 140, clientY: 80 });

    expect(locationButton('SYN-LOC-07')).toHaveAttribute('aria-current', 'true');
    expect(within(props()).getByRole('group', { name: t.map.shape })).toBeInTheDocument();
  });

  it('속성 판의 [도면에서 빼기]로 고른 표식을 뺀다 — 바닥 줄에는 취소 · 저장만 있다', async () => {
    const { user } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    await user.click(locationButton('SYN-LOC-07'));
    await user.click(within(props()).getByRole('button', { name: t.map.remove }));

    expect(within(board()).queryByRole('button', { name: pinName('SYN-LOC-07') })).toBeNull();
    expect(screen.getByText(t.editor.progress(0, 2))).toBeInTheDocument();
    const toolbar = screen.getByRole('toolbar', { name: t.editor.toolbar });
    expect(within(toolbar).getByRole('button', { name: t.map.upload })).toBeInTheDocument();
    expect(within(toolbar).getByRole('button', { name: t.map.reset })).toBeEnabled();
  });

  it('축소 · 확대 · 창에 맞춤 — 50%~400%, 배율 글자가 바뀌고 판에 배율이 실린다', async () => {
    const { user } = renderEditor({ layouts: [withDrawing()] });

    await loaded();
    const toolbar = screen.getByRole('toolbar', { name: t.editor.toolbar });
    const stage = board().closest<HTMLElement>('.layout-editor-board')!;
    expect(within(toolbar).getByText(t.editor.zoomLevel(100))).toBeInTheDocument();
    expect(within(toolbar).getByRole('button', { name: t.editor.zoomFit })).toBeDisabled();

    await user.click(within(toolbar).getByRole('button', { name: t.editor.zoomOut }));
    expect(within(toolbar).getByText(t.editor.zoomLevel(75))).toBeInTheDocument();
    await user.click(within(toolbar).getByRole('button', { name: t.editor.zoomOut }));
    expect(within(toolbar).getByText(t.editor.zoomLevel(50))).toBeInTheDocument();
    expect(stage.style.getPropertyValue('--board-zoom')).toBe('0.5');
    expect(within(toolbar).getByRole('button', { name: t.editor.zoomOut })).toBeDisabled();

    await user.click(within(toolbar).getByRole('button', { name: t.editor.zoomFit }));
    await user.click(within(toolbar).getByRole('button', { name: t.editor.zoomIn }));
    await user.click(within(toolbar).getByRole('button', { name: t.editor.zoomIn }));
    expect(within(toolbar).getByText(t.editor.zoomLevel(150))).toBeInTheDocument();
    expect(stage.style.getPropertyValue('--board-zoom')).toBe('1.5');

    await user.click(within(toolbar).getByRole('button', { name: t.editor.zoomFit }));
    expect(within(toolbar).getByText(t.editor.zoomLevel(100))).toBeInTheDocument();
    expect(stage.style.getPropertyValue('--board-zoom')).toBe('1');
  });
});
