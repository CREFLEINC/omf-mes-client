import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BUSINESS_UNIT_LABEL, routeFormValuesFixture, routeViewFixtures } from './fixtures';
import { RouteFormPane, type RouteFormPaneProps } from './route-form-pane';
import { emptyRouteFormValues } from './route-request';
import type { RouteView } from './types';

const t = messages.approvalRoute;

const [withUnit, allUnits, inactiveRoute] = routeViewFixtures as [RouteView, RouteView, RouteView];

const BUSINESS_UNIT_OPTIONS = [{ value: '9101', label: BUSINESS_UNIT_LABEL }];

const renderPane = (overrides: Partial<RouteFormPaneProps> = {}) => {
  const props: RouteFormPaneProps = {
    mode: 'edit',
    route: withUnit,
    values: routeFormValuesFixture,
    onChange: vi.fn(),
    fieldErrors: {},
    banner: null,
    approvalTypeOptions: [],
    businessUnitOptions: BUSINESS_UNIT_OPTIONS,
    duplicateUnknownNote: null,
    onOpenExisting: null,
    saveDisabledReason: null,
    activateDisabledReason: null,
    isDirty: true,
    isLocked: false,
    onSave: vi.fn(),
    onCancel: vi.fn(),
    onDeactivate: vi.fn(),
    onActivate: vi.fn(),
    ...overrides,
  };

  return { ...render(<RouteFormPane {...props} />), props };
};

describe('RouteFormPane — 입력칸', () => {
  it('값 구간 두 칸을 고칠 수 있다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane({ values: { ...routeFormValuesFixture, minValue: '' } });

    await user.type(screen.getByLabelText(t.fields.minValue), '7');

    expect(props.onChange).toHaveBeenCalledWith({ minValue: '7' });
  });

  it('사업부 선택칸에 「전체 사업부」 선택지가 있다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane();

    await user.click(screen.getByRole('combobox', { name: t.fields.businessUnit }));
    await user.click(screen.getByRole('option', { name: t.values.allBusinessUnitsOption }));

    expect(props.onChange).toHaveBeenCalledWith({ businessUnitId: '' });
  });
});

describe('RouteFormPane — 등록 폼', () => {
  const createProps = { mode: 'create' as const, route: null, values: emptyRouteFormValues() };

  it('팝업의 취소는 등록 폼을 닫는 처리로 간다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane({ ...createProps, isDirty: false });

    await user.click(
      within(screen.getByRole('dialog', { name: t.panes.create })).getByRole('button', {
        name: messages.common.cancel,
      }),
    );

    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(props.onSave).not.toHaveBeenCalled();
  });
});

describe('RouteFormPane — 저장이 막힌 자리', () => {
  it('사유가 없으면 저장 버튼이 열린다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane();

    await user.click(screen.getByRole('button', { name: t.actions.saveRoute }));

    expect(props.onSave).toHaveBeenCalledTimes(1);
  });

  it('활성 중복으로 막히면 기존 결재선을 여는 길이 함께 선다', async () => {
    const user = userEvent.setup();
    const onOpenExisting = vi.fn();
    renderPane({ saveDisabledReason: t.actionReasons.duplicateActive, onOpenExisting });

    expect(screen.getByText(t.actionReasons.duplicateActive)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.actions.openExisting }));

    expect(onOpenExisting).toHaveBeenCalledTimes(1);
  });
});

describe('RouteFormPane — 사용 전환 액션', () => {
  it('사유가 없으면 「다시 사용」을 누를 수 있다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane({ route: inactiveRoute });

    await user.click(screen.getByRole('button', { name: t.actions.activate }));

    expect(props.onActivate).toHaveBeenCalledTimes(1);
  });

  it('「사용 중지」를 누르면 상위가 확인 창을 연다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane();

    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));

    expect(props.onDeactivate).toHaveBeenCalledTimes(1);
  });
});
