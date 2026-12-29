import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { itemFixtures } from './fixtures';
import { ItemAttrsPane } from './item-attrs-pane';
import { itemToAttrsFormValues } from './item-attrs-mappers';
import type { ItemAttrsFormValues } from './types';

const renderPane = (overrides: Partial<Parameters<typeof ItemAttrsPane>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<ItemAttrsFormValues>) => void>();
  const onSave = vi.fn();
  const onCancel = vi.fn();

  render(
    <ItemAttrsPane
      values={itemToAttrsFormValues(itemFixtures[0]!)}
      itemTypeCode="FINISHED"
      uomOptions={[
        { value: '7001', label: '합성 단위 A' },
        { value: '7003', label: '합성 단위 C' },
      ]}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      {...overrides}
    />,
  );

  return { onChange, onSave, onCancel, user: userEvent.setup() };
};

describe('ItemAttrsPane — 유효기한 관리 토글', () => {
  it('토글을 끄면 그 사실만 알린다 — 값 칸을 화면이 지우지 않는다', async () => {
    const { onChange, user } = renderPane();

    await user.click(screen.getByRole('switch', { name: '유효기한 관리' }));

    expect(onChange).toHaveBeenCalledWith({ shelfLifeManaged: false });
  });
});

describe('ItemAttrsPane — 박스마다 번호 매기기', () => {
  it.each(['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL', 'SEMI_FINISHED'])(
    '입고로 들어오는 %s 품목에 보이고 켜면 그 사실을 알린다',
    async (itemTypeCode) => {
      const { onChange, user } = renderPane({ itemTypeCode });

      await user.click(screen.getByRole('switch', { name: '박스마다 번호 매기기' }));

      expect(onChange).toHaveBeenCalledWith({ boxNumbered: true });
    },
  );

  it('반제품에는 소포장 칸 없이 이 칸만 더한다', () => {
    renderPane({ itemTypeCode: 'SEMI_FINISHED' });

    expect(screen.queryByLabelText('소포장 단위 기본값')).toBeNull();
  });

  it('완제품에는 보이지 않는다', () => {
    renderPane({ itemTypeCode: 'FINISHED' });

    expect(screen.queryByRole('switch', { name: '박스마다 번호 매기기' })).toBeNull();
  });
});

describe('ItemAttrsPane — 입력과 액션', () => {
  it('고친 것이 있으면 저장할 수 있다', async () => {
    const { onSave, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe('ItemAttrsPane — IQC 확정 기준 없음 안내', () => {
  const on = { ...itemToAttrsFormValues(itemFixtures[0]!), inspectionRequired: true };
  const notice = '확정된 IQC 검사 기준이 없어 입하 시 검사를 생략합니다.';

  it('IQC 대상이고 확정 기준이 없으면 안내와 「검사 기준 등록」 단추를 보이고, 누르면 옮긴다', async () => {
    const onOpenIqcPlan = vi.fn();
    const { user } = renderPane({ values: on, iqcPlanReady: false, onOpenIqcPlan });

    expect(screen.getByRole('status')).toHaveTextContent(notice);
    await user.click(screen.getByRole('button', { name: '검사 기준 등록' }));
    expect(onOpenIqcPlan).toHaveBeenCalledTimes(1);
  });
});
