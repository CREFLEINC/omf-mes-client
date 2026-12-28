import { Badge } from '@crefle/web-ui';

export const POP_TAB_COUNT_MAX = 999;

export const PopWorkBadge = ({
  count,
  max = 9,
  isAlert = false,
}: {
  count: number;
  max?: number;
  isAlert?: boolean;
}) =>
  count > 0 ? (
    <Badge
      count={count}
      max={max}
      tone={isAlert ? 'error' : 'neutral'}
      className="pop-work-badge"
      aria-hidden="true"
    />
  ) : null;
