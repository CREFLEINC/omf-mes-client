import { Icon } from '@crefle/web-ui';

export const PaneEmptyIcon = ({ name }: { name: 'assignment' | 'layers' }) => (
  <span className="inspection-standard-empty-icon">
    <Icon name={name} size={20} />
  </span>
);
