import { Icon } from '@crefle/web-ui';

export const DoneMessage = ({ text }: { text: string }) => (
  <p className="iqc-inspection-action-note disposal-issue-done-message" data-tone="success">
    <Icon name="check_circle" size={16} aria-hidden />
    {text}
  </p>
);
