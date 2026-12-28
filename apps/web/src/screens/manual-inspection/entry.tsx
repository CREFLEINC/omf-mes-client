import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { ListAddButton } from '../../patterns/po-board';
import { ManualInspectionDetail } from './detail';
import { ManualInspectionDialog } from './dialog';
import {
  TRANSFER_ARRIVAL_TARGET,
  isManualTarget,
  useManualInspection,
  type ManualInspectionType,
} from './queries';

const t = messages.manualInspection;

export const ManualInspectionAdd = ({
  inspectionTypeCode,
  onCreated,
}: {
  inspectionTypeCode: ManualInspectionType;
  onCreated: (inspectionRequestId: number) => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ListAddButton label={t.add} onClick={() => setOpen(true)} />
      {open && (
        <ManualInspectionDialog
          inspectionTypeCode={inspectionTypeCode}
          editing={null}
          onClose={() => setOpen(false)}
          onSaved={(inspectionRequestId) => {
            setOpen(false);
            onCreated(inspectionRequestId);
          }}
        />
      )}
    </>
  );
};

export const ManualDetailSwitch = ({
  inspectionRequestId,
  inspectionTypeCode,
  children,
}: {
  inspectionRequestId: number;
  inspectionTypeCode: ManualInspectionType;
  children: ReactNode;
}) => {
  const request = useManualInspection(inspectionRequestId);
  if (request.data === undefined) return children;
  return isManualTarget(request.data.targetTypeCode) ? (
    <ManualInspectionDetail
      key={inspectionRequestId}
      inspectionRequestId={inspectionRequestId}
      inspectionTypeCode={inspectionTypeCode}
    />
  ) : (
    children
  );
};

export const manualKindColumn = <Row extends { targetTypeCode?: string }>(): Column<Row> => ({
  key: 'kind',
  align: 'center',
  header: t.kindColumn,
  width: '64px',
  render: (row) =>
    isManualTarget(row.targetTypeCode)
      ? t.kindManual
      : row.targetTypeCode === TRANSFER_ARRIVAL_TARGET
        ? t.kindTransferArrival
        : t.kindAuto,
});
