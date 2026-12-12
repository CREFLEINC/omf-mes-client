import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeVersion, planItems, specItems, versionItems } from './fixtures';
import { asId, asOptionValue, ItemPicker, type PickerSlot } from './item-picker';

const t = messages.collectionChannel;

const slot = <TItem,>(items: TItem[], overrides: Partial<PickerSlot<TItem>> = {}) => ({
  items,
  truncated: false,
  isError: false,
  isLoading: false,
  ...overrides,
});

const renderPicker = (props: Partial<Parameters<typeof ItemPicker>[0]> = {}) =>
  render(
    <ItemPicker
      inspectionItemId={null}
      onChangeItem={() => undefined}
      inspectionPlanId={4001}
      onChangePlan={() => undefined}
      inspectionPlanVersionId={4101}
      onChangeVersion={() => undefined}
      plans={slot(planItems)}
      versions={slot(versionItems)}
      specs={slot(specItems)}
      channelUnitCode=""
      uomCodeById={new Map()}
      {...props}
    />,
  );

describe('고르는 칸의 보조 문구', () => {
  it('불러오는 중에는 없다고 말하지 않는다', () => {
    renderPicker({ specs: slot([], { isLoading: true }) });

    expect(screen.queryByText(t.itemPicker.noItems)).not.toBeInTheDocument();
  });

  it('다 받았는데 비었으면 그때 말한다', () => {
    renderPicker({ specs: slot([]) });

    expect(screen.getByText(t.itemPicker.noItems)).toBeInTheDocument();
  });

  it('버전이 없으면 그 사실을 말한다', () => {
    renderPicker({ versions: slot([]) });

    expect(screen.getByText(t.itemPicker.noVersions)).toBeInTheDocument();
  });

  it('불러오지 못했으면 잘림 대신 실패를 말한다', () => {
    renderPicker({ plans: slot([], { isError: true, truncated: true }) });

    expect(screen.getByText(t.itemPicker.plansLoadFailed)).toBeInTheDocument();
    expect(screen.queryByText(t.optionsTruncated)).not.toBeInTheDocument();
  });

  it('잘렸을 뿐이면 잘렸다고만 말한다', () => {
    renderPicker({ plans: slot(planItems, { truncated: true }) });

    expect(screen.getByText(t.optionsTruncated)).toBeInTheDocument();
    expect(screen.queryByText(t.itemPicker.plansLoadFailed)).not.toBeInTheDocument();
  });
});

describe('고른 값과 식별자 옮기기', () => {
  it('고르지 않았으면 빈 값이다', () => {
    expect(asOptionValue(null)).toBe('');
  });

  it('식별자는 그대로 값이 된다', () => {
    expect(asOptionValue(5001)).toBe('5001');
  });

  it('빈 값은 고르지 않은 것이다', () => {
    expect(asId('')).toBeNull();
  });

  it('숫자로 읽을 수 없으면 고르지 않은 것으로 다룬다', () => {
    expect(asId('사이클 타임')).toBeNull();
  });

  it('정수가 아니면 고르지 않은 것으로 다룬다', () => {
    expect(asId('5001.5')).toBeNull();
  });

  it('읽을 수 있으면 식별자가 된다', () => {
    expect(asId('5001')).toBe(5001);
  });
});

describe('버전 선택지 이름', () => {
  it('「Rev 2 · DRAFT」가 아니라 「Rev 2 · 작성중」으로 보인다', () => {
    renderPicker({ versions: slot([makeVersion(4101, 4001, 2, 'DRAFT')]) });

    expect(
      screen.getByText(t.itemPicker.versionOption(2, messages.inspectionStandard.values.draft)),
    ).toBeInTheDocument();
    expect(screen.queryByText(/DRAFT/)).not.toBeInTheDocument();
  });
});
