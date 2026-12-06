import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { LookupResult } from './lookups';
import { TargetPane, WorkOrderHead, WorkOrderSearch } from './target-pane';
import { toWorkOrderView } from './types';
import { workOrderFixtures } from './fixtures';

const t = messages.materialIssueRequest;

/** 최소 갈래 — 역할·라벨이 서는지만 본다. */

const uomLookup: LookupResult = {
  entries: [{ value: '7501', label: 'SAMPLE-UOM-EA · 개', isActive: true }],
  truncated: false,
  isError: false,
  isLoading: false,
  refetch: vi.fn(),
};

const workOrder = toWorkOrderView(workOrderFixtures[0]!);

const renderPane = (override: Partial<Parameters<typeof TargetPane>[0]> = {}) =>
  render(
    <TargetPane
      warehouseOptions={[{ value: '7201', label: 'SAMPLE-WH-01 · 합성 자재창고' }]}
      warehouseId="7201"
      onChangeWarehouse={vi.fn()}
      locationOptions={[{ value: '7301', label: 'SAMPLE-LOC-01 · 합성 위치 가' }]}
      destinationLocationId="7301"
      onChangeDestination={vi.fn()}
      requiredDate=""
      requiredTime=""
      onChangeRequiredDate={vi.fn()}
      onChangeRequiredTime={vi.fn()}
      headerErrors={{}}
      isLocked={false}
      {...override}
    />,
  );

describe('TargetPane', () => {
  it('창고·도착 위치·필요 일자·필요 시각 라벨이 선다', () => {
    renderPane();

    for (const label of [
      t.formFields.warehouse,
      t.formFields.destinationLocation,
      t.formFields.requiredDate,
      t.formFields.requiredTime,
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it('도착 위치가 필수 표식을 갖는다 — 계약이 NOT NULL 인 FK 다', () => {
    renderPane();

    expect(screen.getByLabelText(t.formFields.destinationLocation)).toHaveAttribute(
      'aria-required',
      'true',
    );
  });

  it('고른 W/O 머리 표가 지시수량과 유형 글자를 서버가 준 그대로 보인다', () => {
    render(<WorkOrderHead workOrder={workOrder} uomLookup={uomLookup} />);

    expect(screen.getByRole('group', { name: t.panes.target })).toBeInTheDocument();
    expect(screen.getByText('120 SAMPLE-UOM-EA · 개')).toBeInTheDocument();
    expect(screen.getByText(workOrder.workOrderTypeCode)).toBeInTheDocument();
  });

  it('조회 상자는 W/O 검색칸과 [조회]를 갖고, [조회]가 치던 검색어로 찾는다', async () => {
    const onSearch = vi.fn();
    render(
      <WorkOrderSearch
        searchDraft="WO-01"
        onChangeSearchDraft={vi.fn()}
        onSearch={onSearch}
        isSearching={false}
        isLocked={false}
      />,
    );

    expect(screen.getByLabelText(t.formFields.workOrderSearch)).toBeInTheDocument();
    screen.getByRole('button', { name: messages.common.search }).click();
    expect(onSearch).toHaveBeenCalledWith('WO-01');
  });

  it('필요 시각 오류를 보이는 글자로 낸다', () => {
    renderPane({ headerErrors: { requiredAt: t.errors.requiredTimeMissing } });

    expect(screen.getByText(t.errors.requiredTimeMissing)).toBeInTheDocument();
  });
});
