import { Button, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

const t = messages.stockStatus.material;

export const ExportButton = ({
  disabled,
  onExport,
  describeError,
}: {
  disabled: boolean;
  onExport: () => Promise<void>;
  describeError?: (error: unknown) => string | null;
}) => {
  const toast = useToast();
  const [isExporting, setIsExporting] = useState(false);

  const run = async (): Promise<void> => {
    setIsExporting(true);
    try {
      await onExport();
    } catch (error) {
      toast.show({ variant: 'error', description: describeError?.(error) ?? t.exportFailed });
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
