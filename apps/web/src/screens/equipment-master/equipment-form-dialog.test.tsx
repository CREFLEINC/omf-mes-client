import { ToastProvider } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EquipmentFormDialog, type EquipmentFormDialogProps } from './equipment-form-dialog';
import type { EquipmentHierarchy } from './hierarchy-text';
import type { EquipmentFormValues } from './types';

const t = messages.equipmentMaster;

const values: EquipmentFormValues = {
  equipmentCode: 'EQ-01',
  equipmentName: '프레스 1호기',
  nameVi: '',
  equipmentTypeCode: 'PRESS',
  productionLineId: '101',
  processId: '',
  tonnage: '',
  modelName: '',
  calibrationRequired: false,
};

const hierarchy: EquipmentHierarchy = {
  plantName: '제1공장',
  groupNames: ['프레스라인 A'],
  equipmentName: '프레스 1호기',
  groupAssigned: true,
};

const renderDialog = (overrides: Partial<EquipmentFormDialogProps> = {}) => {
  const onChange = vi.fn();
  const onClose = vi.fn();
  const onSave = vi.fn();
  const onDeactivate = vi.fn();
  const onDispose = vi.fn();

  render(
    <ToastProvider>
      <EquipmentFormDialog
        mode="edit"
        values={values}
        onChange={onChange}
        typeOptions={[{ value: 'PRESS', label: '프레스' }]}
        fieldErrors={{}}
        banner={null}
        codeLockReason={null}
        groupOptions={[{ value: '101', label: 'GRP-A · 프레스 구역' }]}
        processOptions={[{ value: '', label: t.equipmentForm.processNone }]}
        hierarchy={hierarchy}
        statusCode="IN_SERVICE"
        isActive
        statusOptions={[{ value: 'IN_SERVICE', label: '운용' }]}
        isSaving={false}
        onClose={onClose}
        onSave={onSave}
        onDeactivate={onDeactivate}
        onDispose={onDispose}
        {...overrides}
      />
    </ToastProvider>,
  );

  return { onChange, onClose, onSave, onDeactivate, onDispose };
};

describe('EquipmentFormDialog', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { onClose } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('취소는 닫기를 부르고 저장을 부르지 않는다', async () => {
    const user = userEvent.setup();
    const { onClose, onSave } = renderDialog();

    await user.click(screen.getByRole('button', { name: messages.common.cancel }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('사용 중인 설비의 수정 창에 사용 중지와 폐기가 함께 선다', async () => {
    const user = userEvent.setup();
    const { onDeactivate } = renderDialog({ isActive: true });

    expect(screen.getByRole('button', { name: t.actions.disposeEquipment })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('입력을 고치면 그 칸만 담아 알린다', async () => {
    const user = userEvent.setup();
    const { onChange } = renderDialog();

    await user.type(screen.getByRole('textbox', { name: /설비명/ }), '!');

    expect(onChange).toHaveBeenCalledWith({ equipmentName: '프레스 1호기!' });
  });
});
