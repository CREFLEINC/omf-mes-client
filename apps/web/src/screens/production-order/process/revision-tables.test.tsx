import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, jsonResponse } from '../../../test/api-harness';
import { RoutingTable } from './revision-tables';
const fetch = async (req: Request) => {
  expect(req.method).toBe('GET');
  const path = new URL(req.url).pathname;
  if (path.endsWith('/components'))
    return jsonResponse({
      items: Array.from({ length: 23 }, (_, i) => ({
        bomComponentId: i + 1,
        componentItemId: i + 1,
        sequenceNo: i + 1,
        erpChildItemSeq: i,
        requiredQty: i + 1,
        uomId: 1,
        scrapRate: 0,
        isMandatory: true,
        lotTraceRequired: false,
        backflushAllowed: false,
      })),
    });
  if (path === '/planning/boms/1')
    return jsonResponse({ bom: { bomCode: 'ERP-SYN', bomVersion: 1, baseQty: 1, baseUomId: 1 } });
  if (path === '/mdm/uoms')
    return jsonResponse({
      items: [{ uomId: 1, uomCode: 'EA' }],
      page: { page: 1, size: 20, total: 1 },
    });
  if (path.startsWith('/mdm/items/')) {
    const id = Number(path.split('/').at(-1));
    return jsonResponse({
      item: {
        itemId: id,
        itemCode: `MAT-${id}`,
        itemName: id === 1 ? '자재 1 【 원문-100 】' : `자재 ${id}`,
      },
    });
  }
  if (path.endsWith('/operations'))
    return jsonResponse({
      items: Array.from({ length: 23 }, (_, i) => ({
        routingOperationId: i + 1,
        processId: 1,
        operationSeq: (i + 1) * 10,
        operationName: `공정 ${i + 1}`,
        nameKo: `한국어 공정 ${i + 1}`,
        nameVi: `Cong doan ${i + 1}`,
        equipmentRequired: true,
        moldRequired: false,
        materialInputManaged: true,
        productionResultManaged: true,
        inspectionManaged: true,
        isOutsourced: false,
        outputLotRequired: false,
        mesManaged: true,
        standardCycleTimeSec: 20,
        standardYieldRate: 0.98,
      })),
    });
  if (path === '/mdm/processes/1')
    return jsonResponse({ process: { processCode: 'PROC-1', processName: '공정' } });
  return jsonResponse({ routing: { routingCode: 'R1', routingVersion: 1 } });
};
describe('대량 BOM Routing 표', () => {
  it('Routing 공정은 쪽 나눔 없이 순서대로 다 보이고 실제 공정 코드를 조회한다', async () => {
    renderWithProviders(<RoutingTable id={1} />, { fetch });
    const table = await screen.findByRole('table', { name: 'Routing 공정' });
    await within(table).findAllByRole('cell', { name: 'PROC-1' });
    expect(screen.queryByRole('button', { name: '다음' })).toBeNull();
    const row = within(table).getByRole('cell', { name: '공정 23' }).closest('tr')!;
    expect(within(row).getByRole('cell', { name: '23' })).toBeVisible();
    expect(within(table).getByRole('columnheader', { name: '순서' })).toBeVisible();
    expect(within(table).queryByRole('columnheader', { name: '검사 관리' })).toBeNull();
    expect(within(row).getAllByRole('cell')).toHaveLength(
      within(table).getAllByRole('columnheader').length,
    );
    expect(within(row).getByRole('cell', { name: '한국어 공정 23' })).toBeVisible();
    expect(within(row).getByRole('cell', { name: 'Cong doan 23' })).toBeVisible();
    expect(within(row).getByRole('cell', { name: '20초' })).toBeVisible();
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual(expect.arrayContaining(['설비', '금형', '자재 투입']));
    expect(headers).not.toContain('설비 필수');
    const cells = within(row).getAllByRole('cell');
    const at = (name: string) => cells[headers.indexOf(name)]?.textContent;
    expect(at('설비')).toBe('Y');
    expect(at('금형')).toBe('N');
    expect(at('자재 투입')).toBe('Y');
    expect(at('외주')).toBe('N');
    expect(at('MES 관리')).toBe('Y');
    expect(table.closest('.erp-wo-dense-table-scroll')).toHaveClass('is-compact');
  });
});
