import { messages } from '@omf-mes/i18n';

import { useApiClient } from '../../patterns/api-context';
import { PagedSelect } from '../../patterns/select';
import type { CodeAdapter } from './adapters';
import type { HierarchyCode } from './types';

const t = messages.defectCauseCode;

const CODE_SELECT_PAGE_SIZE = 20;

export interface CodeSelectProps {
  id: string;
  adapter: CodeAdapter;
  includeInactive: boolean;
  value: string;
  onPick: (code: HierarchyCode | null) => void;
}

export const CodeSelect = ({ id, adapter, includeInactive, value, onPick }: CodeSelectProps) => {
  const { client } = useApiClient();

  return (
    <PagedSelect
      id={id}
      queryKey={[...adapter.keys.all, 'code-select', includeInactive]}
      fetchPage={async (q, page) => {
        const data = await adapter.fetchList(client, {
          q,
          includeInactive,
          inactiveOnly: false,
          processId: '',
          page,
          size: CODE_SELECT_PAGE_SIZE,
        });
        return {
          options: data.items.map((code) => ({
            value: code.code,
            label: `${code.code} · ${code.name}`,
            data: code,
          })),
          total: data.page.total,
        };
      }}
      selectedOption={value === '' ? null : { value, label: value }}
      leadingOptions={[{ value: '', label: t.filters.all }]}
      value={value}
      placeholder={t.filters.all}
      onOptionChange={(option) => onPick((option.data as HierarchyCode | undefined) ?? null)}
    />
  );
};
