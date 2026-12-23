import { Icon } from '@crefle/web-ui';

export const DoneMessage = ({ text }: { text: string }) => (
  <p className="disposal-issue-done-message">
    <Icon name="check_circle" size={20} aria-hidden />
    {text}
  </p>
);
