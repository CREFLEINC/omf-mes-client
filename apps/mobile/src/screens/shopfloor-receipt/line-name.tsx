import type { DemandLine } from './receipt';

export const LineName = ({ line }: { line: DemandLine }) => (
  <span className="shopfloor-receipt__line-name">
    <span>{line.name}</span>
    {line.more === '' ? null : <span>{line.more}</span>}
  </span>
);
