import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { LookupResult, TerminalCodeNames } from './lookups';
import { EMPTY_TERMINAL, type TerminalDraft } from './terminal-draft';
import { TerminalForm } from './terminal-form';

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

const ManyForm = ({ onDraft }: { onDraft: (draft: TerminalDraft) => void }) => {
  const [draft, setDraft] = useState<TerminalDraft>({
    ...EMPTY_TERMINAL,
    plant: '1',
    terminalTypeCode: 'MOBILE',
    statusCode: 'RUNNING',
  });
  onDraft(draft);

  return (
    <TerminalForm
      draft={draft}
      errors={{}}
      isNew
      saveError={null}
      fieldErrors={{}}
      plants={lookup([{ value: '1', label: 'G1 합성 1공장', isActive: true }])}
      codeNames={noCodes}
      takesMany
      onChange={(patch) => {
        setDraft((current) => ({ ...current, ...patch }));
      }}
    />
  );
};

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
      warehouses: [],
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

  it('창고를 여러 곳 추가하고 기본 창고를 바꾸거나 뺄 수 있다', async () => {
    const user = userEvent.setup();
    let draft: TerminalDraft = EMPTY_TERMINAL;
    renderWithProviders(
      <ManyForm
        onDraft={(next) => {
          draft = next;
        }}
      />,
      {
        fetch: createStubFetch([
          {
            match: (request) => path(request) === '/mdm/warehouses',
            respond: () => jsonResponse(page(WAREHOUSES)),
          },
        ]),
      },
    );
    const add = async (name: string) => {
      await user.click(screen.getByRole('combobox', { name: new RegExp(t.terminal.warehouse) }));
      await user.click(await screen.findByRole('option', { name }));
    };

    await add('A01 합성 자재창고 A');
    await add('P01 합성 제품창고 P');
    await add('P01 합성 제품창고 P');
    expect(draft.warehouses.map((each) => each.value)).toEqual(['11', '12']);
    expect(draft.warehouse).toBe('11');

    await user.click(
      screen.getByRole('radio', { name: `${t.terminal.warehouseMain} P01 합성 제품창고 P` }),
    );
    expect(draft.warehouse).toBe('12');

    await user.click(
      screen.getByRole('button', { name: `P01 합성 제품창고 P ${t.terminal.warehouseRemove}` }),
    );
    expect(draft.warehouses.map((each) => each.value)).toEqual(['11']);
    expect(draft.warehouse).toBe('11');
  });
});
