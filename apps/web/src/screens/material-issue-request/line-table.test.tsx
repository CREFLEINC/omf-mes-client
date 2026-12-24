import { createApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientProvider } from '../../patterns/api-context';
import type { LookupSource } from '../../patterns/lookup-display';
import { lineDraftsFromShortage } from './line-draft';
import { LineTable } from './line-table';
import { shortageFixtures } from './fixtures';
import type { ItemLookupResult, LookupResult } from './lookups';
import { toShortageLineView } from './types';

const t = messages.materialIssueRequest;

const itemLookup: ItemLookupResult = {
  entries: [
    { value: '7401', label: 'SAMPLE-ITEM-01 · 합성 품목 가', isActive: true, baseUomId: 7501 },
    { value: '7402', label: 'SAMPLE-ITEM-02 · 합성 품목 나', isActive: true, baseUomId: 7501 },
    { value: '7403', label: 'SAMPLE-ITEM-03 · 합성 품목 다', isActive: true, baseUomId: 7502 },
  ],
  truncated: false,
  isError: false,
  isLoading: false,
  refetch: vi.fn(),
};

const uomLookup: LookupResult = {
  entries: [{ value: '7501', label: 'SAMPLE-UOM-EA · 개', isActive: true }],
  truncated: false,
  isError: false,
  isLoading: false,
  refetch: vi.fn(),
};

const uomOptions = uomLookup.entries.map((entry) => ({ value: entry.value, label: entry.label }));

const queryClient = new QueryClient();
const apiClient = createApiClient({ baseUrl: 'http://test.invalid' });
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <ApiClientProvider client={apiClient}>{children}</ApiClientProvider>
  </QueryClientProvider>
);

const renderTable = (
  rows = lineDraftsFromShortage(shortageFixtures.map(toShortageLineView)),
  itemNameSources: ReadonlyMap<string, LookupSource> = new Map(),
) =>
  render(
    <LineTable
      rows={rows}
      errors={{}}
      itemLookup={itemLookup}
      itemNameSources={itemNameSources}
      uomLookup={uomLookup}
      uomOptions={uomOptions}
      onPatch={vi.fn()}
      onRemove={vi.fn()}
    />,
    { wrapper },
  );

describe('LineTable', () => {
  it('BOM 유래 줄은 요청 수량만 고칠 수 있고 품목·단위는 읽기 전용 글자다', () => {
    renderTable();

    expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toBeEnabled();
    expect(screen.queryByLabelText(t.lineTable.itemLabel(1))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.lineTable.uomLabel(1))).not.toBeInTheDocument();
    expect(screen.getByText('SAMPLE-ITEM-01 · 합성 품목 가')).toBeInTheDocument();
  });

  it('BOM 밖 줄에 경고 표식이 서되 입력칸은 잠기지 않는다', () => {
    renderTable();

    expect(screen.getAllByText(t.warnings.outsideBom)).toHaveLength(1);
    expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(3))).toBeEnabled();
  });
});
