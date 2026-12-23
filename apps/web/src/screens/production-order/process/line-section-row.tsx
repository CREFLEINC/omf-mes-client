import { Icon } from '@crefle/web-ui';

export interface LineSection {
  label: string;
  /** 있으면 접고 펴는 제목이다 */
  toggle?: { expanded: boolean; onToggle: () => void };
}

export const LineSectionRow = ({
  section: { label, toggle },
  colSpan,
}: {
  section: LineSection;
  colSpan: number;
}) => (
  <tr className="erp-wo-line-section">
    <th scope="rowgroup" colSpan={colSpan}>
      {toggle === undefined ? (
        <span>{label}</span>
      ) : (
        <button type="button" aria-expanded={toggle.expanded} onClick={toggle.onToggle}>
          <Icon name={toggle.expanded ? 'expand_more' : 'chevron_right'} size={18} aria-hidden />
          <span>{label}</span>
        </button>
      )}
    </th>
  </tr>
);
