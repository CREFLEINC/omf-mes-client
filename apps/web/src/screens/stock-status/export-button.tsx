import { Button, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

const t = messages.stockStatus.material;

export const ExportButton = ({
  disabled,
  onExport,
}: {
  disabled: boolean;
  onExport: () => Promise<void>;
}) => {
  const toast = useToast();
  const [isExporting, setIsExporting] = useState(false);

  const run = async (): Promise<void> => {
    setIsExporting(true);
    try {
      await onExport();
    } catch {
      toast.show({ variant: 'error', description: t.exportFailed });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Button
      size="sm"
      variant="outlined"
      leadingIcon={<Icon name="download" size={18} aria-hidden="true" />}
      disabled={isExporting || disabled}
      onClick={() => {
        void run();
      }}
    >
      {isExporting ? t.exporting : t.export}
    </Button>
  );
};
