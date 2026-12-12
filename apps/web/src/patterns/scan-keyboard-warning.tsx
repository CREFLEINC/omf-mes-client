import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

export const isNonEnglishInput = (value: string): boolean => /[^\x20-\x7E]/.test(value);

export const SCAN_FIELD_WARN_CLASS = 'scan-field-warn';

export const ScanKeyboardWarning = ({ id }: { id: string }) => (
  <p id={id} className="scan-keyboard-warning" role="alert">
    <Icon name="warning" size={16} aria-hidden />
    {messages.inspectionDocuments.scan.keyboardWarning}
  </p>
);
