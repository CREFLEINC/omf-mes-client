import { Button, Icon } from '@crefle/web-ui';

export interface NonconformanceLinkButtonProps {
  nonconformanceNo: string;
  text?: string;
  label: string;
  onClick: () => void;
}

export const NonconformanceLinkButton = ({
  nonconformanceNo,
  text,
  label,
  onClick,
}: NonconformanceLinkButtonProps) => (
  <Button
    variant="outlined"
    size="sm"
    className="disposition-nc-link"
    aria-label={label}
    onClick={onClick}
  >
    {text ?? nonconformanceNo}
    <Icon name="open_in_new" size={16} aria-hidden />
  </Button>
);
