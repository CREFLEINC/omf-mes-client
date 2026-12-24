import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { itemResourceMapFixtures } from './fixtures';
import {
  createItemResourceMapFormValues,
  toItemResourceMapFormValues,
  type ItemResourceMapFormValues,
} from './item-resource-map-draft';
import { ItemResourceMapFormDialog } from './item-resource-map-form-dialog';
import type { SelectOption } from './types';

const picker = messages.resourcePicker;

const PROCESSES: SelectOption[] = [{ value: '3001', label: 'SYN-PROC-01 · 합성 공정 가' }];

const page = (items: unknown[]) => ({ items, page: { page: 1, size: 20, total: items.length } });

const resourceFetch = createStubFetch([
  {
    match: (request) => new URL(request.url).pathname === '/mdm/equipments',
    respond: () =>
      jsonResponse(
        page([
          {
            equipmentId: 8003,
            plantId: 9001,
            equipmentCode: 'SYN-EQ-03',
            equipmentName: '합성 설비 C',
            productionLineId: null,
            isActive: true,
          },
        ]),
      ),
  },
  {
    match: (request) => new URL(request.url).pathname === '/mdm/molds',
    respond: () =>
      jsonResponse(
        page([
          {
            moldId: 8503,
            plantId: 9001,
            moldCode: 'SYN-MOLD-03',
            moldName: '합성 금형 C',
            isActive: true,
          },
        ]),
      ),
  },
]);

const renderDialog = (overrides: Partial<Parameters<typeof ItemResourceMapFormDialog>[0]> = {}) => {
  const onClose = vi.fn<() => void>();
  const onSave = vi.fn<(values: ItemResourceMapFormValues) => void>();

  renderWithProviders(
    <ItemResourceMapFormDialog
      row={null}
      initialValues={createItemResourceMapFormValues()}
      plantId={9001}
      plantLabel="SYN-PLANT-01 · 합성 공장"
      rows={itemResourceMapFixtures}
      processOptions={() => PROCESSES}
      fieldErrors={{}}
      banner={null}
      isSaving={false}
      onClose={onClose}
      onSave={onSave}
      {...overrides}
    />,
    { fetch: resourceFetch, route: '/' },
  );

  return { onClose, onSave, user: userEvent.setup() };
};

const pickFrom = async (
  user: ReturnType<typeof userEvent.setup>,
  field: '설비' | '금형',
  code: string,
): Promise<void> => {
  await user.click(screen.getByLabelText(field));
  const dialog = within(
    screen.getByRole('dialog', {
      name: field === '설비' ? picker.title.equipment : picker.title.mold,
    }),
  );
  await user.click(await dialog.findByRole('checkbox', { name: code }));
  await user.click(dialog.getByRole('button', { name: picker.pick }));
};

describe('ItemResourceMapFormDialog — 찾기 창으로 고르기', () => {
  it('설비를 고르면 칸에 코드와 이름이 서고 그 설비로 저장한다', async () => {
    const { onSave, user } = renderDialog();

    await pickFrom(user, '설비', 'SYN-EQ-03');

    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByLabelText('설비')).toHaveValue('SYN-EQ-03 · 합성 설비 C');

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ equipmentId: '8003', moldId: '' }),
    );
  });

  it('지우기는 칸을 비우고 저장 값에서도 뺀다', async () => {
    const row = itemResourceMapFixtures[0]!;
    const { onSave, user } = renderDialog({ row, initialValues: toItemResourceMapFormValues(row) });

    await user.click(screen.getByRole('button', { name: picker.clear.mold }));

    expect(screen.getByLabelText('금형')).toHaveValue('');

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ equipmentId: '8001', moldId: '' }),
    );
  });

  it('찾기 창을 취소하면 값이 그대로다', async () => {
    const { onClose, user } = renderDialog();

    await user.click(screen.getByLabelText('금형'));
    await user.click(
      within(screen.getByRole('dialog', { name: picker.title.mold })).getByRole('button', {
        name: picker.cancel,
      }),
    );

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByLabelText('금형')).toHaveValue('');
  });

  it('찾기 창의 검색칸에서 엔터를 쳐도 저장하지 않는다', async () => {
    const { onSave, user } = renderDialog({
      initialValues: { ...createItemResourceMapFormValues(), moldId: '8503' },
    });

    await user.click(screen.getByLabelText('금형'));
    await user.type(
      within(screen.getByRole('dialog', { name: picker.title.mold })).getByLabelText(
        picker.keywordLabel,
      ),
      'x{Enter}',
    );

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: picker.title.mold })).toBeInTheDocument();
  });
});

describe('ItemResourceMapFormDialog — 저장', () => {
  it('설비·금형이 둘 다 비면 저장하지 않고 설비 칸에 오류를 낸다', async () => {
    const { onSave, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('설비나 금형 중 하나 이상 선택해 주세요.')).toBeInTheDocument();
  });

  it('금형만 골라도 저장한다', async () => {
    const { onSave, user } = renderDialog();

    await pickFrom(user, '금형', 'SYN-MOLD-03');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ moldId: '8503', equipmentId: '' }),
    );
  });

  it('이미 있는 조합이면 저장하지 않는다', async () => {
    const { onSave, user } = renderDialog({
      initialValues: { ...createItemResourceMapFormValues(), moldId: '8502' },
    });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/공정, 설비, 금형이 같은 행이 이미 있습니다/)).toBeInTheDocument();
  });
});

describe('ItemResourceMapFormDialog — 생산 전환 시간(서버 #1216)', () => {
  it('금형 교체 · 퍼징 시간은 0~1440 정수(분)만 받고, 지금 값을 보인다', async () => {
    const row = itemResourceMapFixtures[0]!;
    const { user, onSave } = renderDialog({ row, initialValues: toItemResourceMapFormValues(row) });
    const moldChange = screen.getByLabelText('금형 교체 시간(분)');
    expect(moldChange).toHaveValue(30);
    expect(screen.getByLabelText('퍼징 시간(분)')).toHaveValue(15);
    await user.clear(moldChange);
    await user.type(moldChange, '1500');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('0~1440 사이의 정수(분)로 입력해 주세요.')).toBeVisible();
    await user.clear(moldChange);
    await user.type(moldChange, '45');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ moldChangeMinutes: '45', purgeMinutes: '15' }),
    );
  });
});
