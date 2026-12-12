import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { WarehouseFormPane, type WarehouseFormPaneProps } from './warehouse-form-pane';

const t = messages.warehouseLocation;

export type WarehouseEditDialogProps = WarehouseFormPaneProps & {
  open: boolean;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onClose: () => void;
};

export const WarehouseEditDialog = ({
  open,
  onClose,
  isDirty,
  isSaving,
  onSave,
  ...paneProps
}: WarehouseEditDialogProps) => (
  <Dialog
    className="location-dialog dialog-icon-edit"
    open={open}
    onClose={onClose}
    size="lg"
    title={t.warehouseInfo.editTitle}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
          {messages.common.save}
        </Button>
      </>
    }
  >
    <WarehouseFormPane {...paneProps} />
  </Dialog>
);
