import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExcelJS from 'exceljs';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { ItemLineImportDialog } from './item-line-import-dialog';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const excelFile = async (rows: ExcelJS.CellValue[][]): Promise<File> => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('생산 품목');
  sheet.getRow(1).values = [
    '생산라인 코드',
    '품목코드',
    '기본 생산라인',
    '우선순위',
    '사용',
    '비고',
  ];
  rows.forEach((values, index) => {
    sheet.getRow(index + 2).values = values;
  });
  return new File([await workbook.xlsx.writeBuffer()], 'lines.xlsx', { type: XLSX_TYPE });
};

interface SentBody {
  plantId: number;
  lines: { lineCode: string | null; itemCode: string | null }[];
}

const answerOf = (path: string, body: SentBody) => ({
  lineCount: body.lines.length,
  errorLineCount: 1,
  lines: body.lines.map((sent, index) => {
    const failed = sent.lineCode === 'OP9';
    const registered = path.endsWith('/item-production-line-imports') && !failed;
    return {
      index,
      itemId: 10 + index,
      itemName: `품목 ${String(index)}`,
      productionLineId: failed ? null : 88,
      action: failed ? null : index === 0 ? 'UPDATE' : 'CREATE',
      itemProductionLineId: registered ? 500 + index : null,
      errors: failed
        ? [
            {
              scope: 'field',
              field: 'lineCode',
              code: 'INVALID',
              message: '이 공장에 없는 생산라인 코드입니다.',
            },
          ]
        : [],
    };
  }),
});

const mount = () => {
  const posts: { path: string; body: SentBody; key: string | null }[] = [];
  renderWithProviders(
    <ItemLineImportDialog plantId={31} plantName="OA Plant" onClose={vi.fn()} />,
    {
      fetch: async (request) => {
        const url = new URL(request.url);
        const body = (await request.json()) as SentBody;
        posts.push({ path: url.pathname, body, key: request.headers.get('Idempotency-Key') });
        return jsonResponse(answerOf(url.pathname, body));
      },
    },
  );
  return { posts };
};

const rows: ExcelJS.CellValue[][] = [
  ['OP1', 'A3EPWY2', 'Y', 100, 'Y', ''],
  ['OP2', 'A3EPWY2', 'N', 200, 'Y', '두 번째'],
  ['OP9', 'AAR5WY1', 'Y', 100, 'Y', ''],
  ['PP2', 'A4F4WY2', 'Y', 'abc', 'Y', ''],
];

it('읽은 행을 보여 주고, 읽지 못한 행은 빼고 검사한다', async () => {
  const { posts } = mount();
  const user = userEvent.setup();

  await user.upload(
    screen.getByLabelText('파일 선택', { selector: 'input' }),
    await excelFile(rows),
  );

  const table = await screen.findByRole('table', { name: '업로드할 생산 품목' });
  expect(within(table).getAllByRole('row')).toHaveLength(5);
  expect(screen.getByRole('status')).toHaveTextContent('총 4행');
  expect(within(table).getByText('읽을 수 없는 값: 우선순위')).toBeVisible();

  await user.click(screen.getByRole('button', { name: '검사' }));

  expect(await screen.findByText('이 공장에 없는 생산라인 코드입니다.')).toBeVisible();
  expect(
    screen.getByText('오류가 있는 행이 2개입니다. 오류가 있는 행은 등록되지 않습니다.'),
  ).toBeVisible();
  expect(within(table).getByText('기존 연결 수정')).toBeVisible();
  expect(within(table).getByText('새로 등록')).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0]?.path).toBe('/mdm/item-production-line-imports:validate');
  expect(posts[0]?.body).toEqual({
    plantId: 31,
    lines: [
      {
        lineCode: 'OP1',
        itemCode: 'A3EPWY2',
        isDefault: true,
        priorityNo: 100,
        isActive: true,
        remarks: null,
      },
      {
        lineCode: 'OP2',
        itemCode: 'A3EPWY2',
        isDefault: false,
        priorityNo: 200,
        isActive: true,
        remarks: '두 번째',
      },
      {
        lineCode: 'OP9',
        itemCode: 'AAR5WY1',
        isDefault: true,
        priorityNo: 100,
        isActive: true,
        remarks: null,
      },
    ],
  });
});

it('등록하면 새로 등록과 수정 건수, 제외한 행 수를 알린다', async () => {
  const { posts } = mount();
  const user = userEvent.setup();

  await user.upload(
    screen.getByLabelText('파일 선택', { selector: 'input' }),
    await excelFile(rows),
  );
  await screen.findByRole('table', { name: '업로드할 생산 품목' });
  await user.click(screen.getByRole('button', { name: '등록' }));

  expect(
    await screen.findByText(
      '1건을 새로 등록하고 1건을 수정했습니다. 오류가 있는 행 2개는 등록하지 않았습니다.',
    ),
  ).toBeVisible();
  expect(screen.getByText('수정 완료')).toBeVisible();
  expect(screen.getByText('등록 완료')).toBeVisible();
  expect(posts[0]?.path).toBe('/mdm/item-production-line-imports');
  expect(posts[0]?.key).not.toBeNull();
});
