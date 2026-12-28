import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { defaultFilters, toDocumentQuery, toQuery } from './model';
import {
  DOWNLOAD_LIMIT,
  DownloadTooLargeError,
  useDownloadMovementDocuments,
  useDownloadMovements,
} from './queries';

const STATE = {
  filters: defaultFilters('2026-12-27'),
  result: null,
  documentStatus: null,
  page: 3,
};

const outcomeOf = (download: { isSuccess: boolean; error: Error | null }): string =>
  download.isSuccess
    ? '저장함'
    : download.error instanceof DownloadTooLargeError
      ? '막음'
      : download.error === null
        ? '대기'
        : '실패';

const Probe = () => {
  const items = useDownloadMovements('items.csv');
  const documents = useDownloadMovementDocuments('documents.csv');

  return (
    <>
      <button
        type="button"
        onClick={() => {
          items.mutate(toQuery(1, STATE, 50));
        }}
      >
        품목별
      </button>
      <button
        type="button"
        onClick={() => {
          documents.mutate(toDocumentQuery(1, STATE, 50));
        }}
      >
        전표별
      </button>
      <p>
        품목별 {outcomeOf(items)} 전표별 {outcomeOf(documents)}
      </p>
    </>
  );
};

const setup = (total: number) => {
  const asked: URL[] = [];
  const saved = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  renderWithProviders(<Probe />, {
    fetch: async (request) => {
      const url = new URL(request.url);
      asked.push(url);
      const page = Number(url.searchParams.get('page'));
      const size = Number(url.searchParams.get('size'));

      return jsonResponse({
        items: Array.from(
          { length: Math.max(0, Math.min(size, total - (page - 1) * size)) },
          () => ({
            itemId: 1,
            itemCode: 'SYN-IT-1',
            itemName: '합성 커버',
            uomCode: 'EA',
            documentNo: 'SYN-GI-1',
            businessDate: '2026-12-17',
          }),
        ),
        page: { page, size, total },
      });
    },
  });

  return { asked, saved, user: userEvent.setup() };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('창고 간 수불 확인의 엑셀 다운로드', () => {
  it('상한을 넘으면 첫 쪽만 묻고 파일을 만들지 않는다', async () => {
    const { asked, saved, user } = setup(DOWNLOAD_LIMIT + 1);

    await user.click(screen.getByRole('button', { name: '품목별' }));
    await user.click(screen.getByRole('button', { name: '전표별' }));

    expect(await screen.findByText('품목별 막음 전표별 막음')).toBeVisible();
    expect(asked.map((url) => `${url.pathname} ${url.searchParams.get('page') ?? ''}`)).toEqual([
      '/logistics/warehouse-movements 1',
      '/logistics/warehouse-movement-documents 1',
    ]);
    expect(saved).not.toHaveBeenCalled();
  });

  it('상한 안이면 끝까지 받아 파일을 만든다', async () => {
    const { asked, saved, user } = setup(DOWNLOAD_LIMIT);

    await user.click(screen.getByRole('button', { name: '품목별' }));

    expect(await screen.findByText('품목별 저장함 전표별 대기')).toBeVisible();
    expect(asked).toHaveLength(DOWNLOAD_LIMIT / 200);
    expect(saved).toHaveBeenCalledTimes(1);
  });
});
