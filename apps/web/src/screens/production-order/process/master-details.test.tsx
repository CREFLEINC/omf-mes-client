import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { MasterDetails } from './master-details';

const options = [
  { value: '21', label: 'R1 Rev 1' },
  { value: '22', label: 'R2 Rev 2' },
];
const mount = (locked: boolean) => {
  renderWithProviders(
    <MasterDetails bomId="11" routingId="21" itemId={1} options={options} locked={locked} />,
    {
      fetch: async (req) => {
        expect(req.method).toBe('GET');
        if (req.url.endsWith('/boms/11'))
          return jsonResponse({
            bom: { bomCode: 'ERP-SYN', bomVersion: 2, baseQty: 1, baseUomId: 1 },
          });
        if (/\/routings\/\d+$/.test(new URL(req.url).pathname))
          return jsonResponse({
            routing: {
              routingCode: 'R1',
              routingVersion: 1,
              statusCode: 'CONFIRMED',
              isDefault: true,
            },
          });
        if (req.url.endsWith('/operations'))
          return jsonResponse({
            items: [
              {
                routingOperationId: 1,
                operationSeq: 10,
                operationName: req.url.includes('/21/') ? '사출' : '검사',
              },
            ],
          });
        return jsonResponse({ items: [], page: { total: 0 } });
      },
    },
  );
};
describe('BOM Routing 본문 상세', () => {
  it.each([false, true])('편성 완료=%s 계획에서 개정을 바꿀 수 없다', async (locked) => {
    mount(locked);
    await screen.findByRole('cell', { name: '사출' });
    expect(screen.getByText('R1 개정 1')).toBeVisible();
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
