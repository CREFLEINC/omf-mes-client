import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { LookupResult, TerminalCodeNames } from './lookups';
import { TerminalProcessMapScreen } from './screen';
import { EMPTY_TERMINAL, toCreateBody, toTerminalDraft, toUpdateBody } from './terminal-draft';
import { TerminalForm } from './terminal-form';
import { toTerminalView } from './types';
import { SessionProvider } from '../../patterns/session';

const t = messages.terminalProcessMap;
const path = (request: Request): string => new URL(request.url).pathname;
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 100, total: items.length } });

const warehouse = (warehouseId: number, plantId: number, code: string, name: string) => ({
  warehouseId,
  plantId,
  businessUnitId: 1,
  warehouseCode: code,
  warehouseName: name,
  warehouseTypeCode: 'RAW',
  managementLevelCode: 'LOCATION',
  isExternal: false,
  isDefect: false,
  isActive: true,
  isAnyProcess: false,
});

const WAREHOUSES = [
  warehouse(11, 1, 'A01', '합성 자재창고 A'),
  warehouse(12, 1, 'P01', '합성 제품창고 P'),
  warehouse(21, 2, 'B01', '다른 공장 창고'),
  { ...warehouse(13, 1, 'X01', '중지 창고'), isActive: false },
];

const lookup = (entries: LookupResult['entries']): LookupResult => ({
  entries,
  truncated: false,
  isError: false,
  error: null,
  isLoading: false,
  refetch: vi.fn(),
});

const noCodes: TerminalCodeNames = (() => {
  const empty = { nameOf: (code: string) => code, entries: [] };
  return { type: empty.nameOf, status: empty.nameOf, typeLookup: empty, statusLookup: empty };
})();

describe('W-CO-06 단말 창고(피처 002)', () => {
  it('US5-1 창고는 누르면 검색란 · 선택지가 펼쳐진다 — 단말 공장의 사용 중인 창고만, 비우면 미지정, 공장을 바꾸면 비운다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const queries: URL[] = [];
    renderWithProviders(
      <TerminalForm
        draft={{ ...EMPTY_TERMINAL, plant: '1', statusCode: 'RUNNING' }}
        errors={{}}
        isNew
        saveError={null}
        fieldErrors={{}}
        plants={lookup([
          { value: '1', label: 'G1 합성 1공장', isActive: true },
          { value: '2', label: 'G2 합성 2공장', isActive: true },
        ])}
        codeNames={noCodes}
        onChange={onChange}
      />,
      {
        fetch: createStubFetch([
          {
            match: (request) => path(request) === '/mdm/warehouses',
            respond: (request) => {
              queries.push(new URL(request.url));
              return jsonResponse(page(WAREHOUSES));
            },
          },
        ]),
      },
    );

    const field = screen.getByRole('combobox', { name: t.terminal.warehouse });
    expect(field).toHaveTextContent(t.terminal.equipmentNone);

    await user.click(field);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('searchbox')).toBeInTheDocument();
    await screen.findByRole('option', { name: 'P01 합성 제품창고 P' });
    expect(screen.queryByRole('option', { name: 'B01 다른 공장 창고' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'X01 중지 창고' })).toBeNull();
    expect(queries[0]?.searchParams.get('plantId')).toBe('1');

    await user.click(screen.getByRole('option', { name: 'P01 합성 제품창고 P' }));
    expect(onChange).toHaveBeenLastCalledWith({
      warehouse: '12',
      warehouseLabel: 'P01 합성 제품창고 P',
    });

    await user.click(screen.getByRole('combobox', { name: t.terminal.plant }));
    await user.click(await screen.findByRole('option', { name: 'G2 합성 2공장' }));
    expect(onChange).toHaveBeenLastCalledWith({
      plant: '2',
      warehouse: '',
      warehouseLabel: '',
      equipment: '',
      equipmentLabel: '',
    });
  });

  it('POP 설비는 단말 공장의 것만 — 다른 공장 설비가 붙으면 POP 의 W/O 조회가 401 로 막힌다(.72 POP-INJ-001 · 2026-12-11)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const queries: URL[] = [];
    const equipment = (equipmentId: number, plantId: number, code: string, name: string) => ({
      equipmentId,
      plantId,
      equipmentCode: code,
      equipmentName: name,
      equipmentTypeCode: 'INJECTION',
      statusCode: 'IN_SERVICE',
      isActive: true,
    });
    const props = {
      errors: {},
      isNew: true,
      saveError: null,
      fieldErrors: {},
      plants: lookup([{ value: '1', label: 'G1 합성 1공장', isActive: true }]),
      codeNames: noCodes,
      onChange,
    };
    const stub = createStubFetch([
      {
        match: (request) => path(request) === '/mdm/equipments',
        respond: (request) => {
          queries.push(new URL(request.url));
          return jsonResponse(
            page([
              equipment(5, 1, 'EQ5', '합성 사출기 1호'),
              equipment(3, 2, 'EQ3', '다른 공장 사출기'),
            ]),
          );
        },
      },
    ]);
    const popDraft = { ...EMPTY_TERMINAL, terminalTypeCode: 'POP' };
    const { unmount } = renderWithProviders(<TerminalForm draft={popDraft} {...props} />, {
      fetch: stub,
    });

    const locked = screen.getByRole('combobox', { name: t.terminal.equipment });
    expect(locked).toBeDisabled();
    expect(locked).toHaveTextContent(t.terminal.warehouseNeedsPlant);
    unmount();

    renderWithProviders(<TerminalForm draft={{ ...popDraft, plant: '1' }} {...props} />, {
      fetch: stub,
    });
    await user.click(screen.getByRole('combobox', { name: t.terminal.equipment }));
    await screen.findByRole('option', { name: 'EQ5 · 합성 사출기 1호' });
    expect(screen.queryByRole('option', { name: 'EQ3 · 다른 공장 사출기' })).toBeNull();
    expect(queries[0]?.searchParams.get('plantId')).toBe('1');
  });

  it('POP 은 창고를 고르면 설비를 떼고, 창고가 있는 동안 설비 칸이 잠긴다(사용자 지시 2026-12-09)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const props = {
      errors: {},
      isNew: true,
      saveError: null,
      fieldErrors: {},
      plants: lookup([{ value: '1', label: 'G1 합성 1공장', isActive: true }]),
      codeNames: noCodes,
      onChange,
    };
    const stub = createStubFetch([
      {
        match: (request) => path(request) === '/mdm/warehouses',
        respond: () => jsonResponse(page(WAREHOUSES)),
      },
    ]);
    const popDraft = {
      ...EMPTY_TERMINAL,
      plant: '1',
      terminalTypeCode: 'POP',
      equipment: '5',
      equipmentLabel: 'EQ5 합성 설비',
    };
    const { unmount } = renderWithProviders(<TerminalForm draft={popDraft} {...props} />, {
      fetch: stub,
    });

    expect(screen.getByRole('combobox', { name: t.terminal.equipment })).toBeEnabled();
    await user.click(screen.getByRole('combobox', { name: t.terminal.warehouse }));
    await user.click(await screen.findByRole('option', { name: 'P01 합성 제품창고 P' }));
    expect(onChange).toHaveBeenLastCalledWith({
      warehouse: '12',
      warehouseLabel: 'P01 합성 제품창고 P',
      equipment: '',
      equipmentLabel: '',
    });
    unmount();

    renderWithProviders(
      <TerminalForm
        draft={{ ...popDraft, equipment: '', equipmentLabel: '', warehouse: '12' }}
        {...props}
      />,
      { fetch: stub },
    );
    const equipment = screen.getByRole('combobox', { name: t.terminal.equipment });
    expect(equipment).toBeDisabled();
    expect(equipment).toHaveTextContent(t.terminal.equipmentWarehouseSet);
  });

  it('수정 창의 공장은 고를 수 없고 「코드 · 이름」 글자로만 보인다', () => {
    renderWithProviders(
      <TerminalForm
        draft={{ ...EMPTY_TERMINAL, plant: '2', terminalTypeCode: 'MOBILE', statusCode: 'RUNNING' }}
        errors={{}}
        isNew={false}
        saveError={null}
        fieldErrors={{}}
        plants={lookup([
          { value: '1', label: 'G1 · 합성 1공장', isActive: true },
          { value: '2', label: 'G2 · 합성 2공장', isActive: true },
        ])}
        codeNames={noCodes}
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole('combobox', { name: t.terminal.plant })).toBeNull();
    expect(screen.getByRole('status', { name: t.terminal.plant })).toHaveTextContent(
      'G2 · 합성 2공장',
    );
  });

  it('공장을 고르기 전에는 창고 칸이 잠겨 「공장 먼저 선택」을 보인다', () => {
    renderWithProviders(
      <TerminalForm
        draft={{ ...EMPTY_TERMINAL }}
        errors={{}}
        isNew
        saveError={null}
        fieldErrors={{}}
        plants={lookup([])}
        codeNames={noCodes}
        onChange={vi.fn()}
      />,
    );

    const field = screen.getByRole('combobox', { name: t.terminal.warehouse });
    expect(field).toBeDisabled();
    expect(field).toHaveTextContent(t.terminal.warehouseNeedsPlant);
  });

  it('US5-1 저장 본문 — 등록은 고르면 warehouseId, 수정은 비우면 null 로 뗀다', () => {
    const filled = {
      ...EMPTY_TERMINAL,
      terminalCode: 'SYN-MOB',
      plant: '1',
      terminalTypeCode: 'MOBILE',
    };

    expect(toCreateBody({ ...filled, warehouse: '11' }).warehouseId).toBe(11);
    expect('warehouseId' in toCreateBody(filled)).toBe(false);
    expect(toUpdateBody({ ...filled, statusCode: 'RUNNING', warehouse: '12' }).warehouseId).toBe(
      12,
    );
    expect(toUpdateBody({ ...filled, statusCode: 'RUNNING' }).warehouseId).toBeNull();
  });

  it('US5-1 응답의 창고를 폼과 목록 값으로 옮긴다 — 없으면 공장 전체', () => {
    const base = {
      terminalId: 1,
      terminalCode: 'SYN-MOB',
      plantId: 1,
      terminalTypeCode: 'MOBILE',
      statusCode: 'RUNNING',
      isActive: true,
      isAnyProcess: false,
      versionNo: 1,
    };
    const view = toTerminalView({ ...base, warehouseId: 11, warehouseName: '합성 자재창고 A' });
    expect(view.warehouseName).toBe('합성 자재창고 A');
    expect(toTerminalDraft(view).warehouse).toBe('11');

    const plain = toTerminalView(base);
    expect(plain.warehouseId).toBeNull();
    expect(toTerminalDraft(plain).warehouse).toBe('');
  });

  it('US5-1 단말 목록에 「창고」 열 — 없으면 「—」(사용자 지시 2026-11-24)', async () => {
    const terminals = [
      {
        terminalId: 1,
        terminalCode: 'SYN-MOB-01',
        warehouseId: 11,
        warehouseName: '합성 자재창고 A',
      },
      { terminalId: 2, terminalCode: 'SYN-MOB-02' },
    ].map((row) => ({
      plantId: 1,
      terminalTypeCode: 'MOBILE',
      statusCode: 'RUNNING',
      registrationStatusCode: 'REGISTERED',
      isActive: true,
      isAnyProcess: false,
      versionNo: 1,
      ...row,
    }));
    renderWithProviders(
      <SessionProvider>
        <TerminalProcessMapScreen />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch([
          {
            match: (request) => path(request) === '/mdm/terminals',
            respond: () => jsonResponse(page(terminals)),
          },
          {
            match: (request) => path(request) === '/mdm/code-values',
            respond: () => jsonResponse(page([])),
          },
          {
            match: (request) =>
              ['/mdm/plants', '/mdm/equipments', '/mdm/processes'].includes(path(request)),
            respond: () => jsonResponse(page([])),
          },
        ]),
        route: '/system/terminal-process-map',
        dataRouter: true,
      },
    );

    expect(await screen.findByRole('columnheader', { name: t.list.warehouse })).toBeInTheDocument();
    const first = (await screen.findByRole('button', { name: 'SYN-MOB-01' })).closest('tr');
    const second = screen.getByRole('button', { name: 'SYN-MOB-02' }).closest('tr');
    expect(within(first as HTMLElement).getByText('합성 자재창고 A')).toBeInTheDocument();
    expect(within(second as HTMLElement).getAllByText(t.list.notAvailable).length).toBeGreaterThan(
      0,
    );
    expect(within(second as HTMLElement).queryByText(t.list.warehouseAll)).not.toBeInTheDocument();
  });
});
