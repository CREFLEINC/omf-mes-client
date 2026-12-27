import type { SelectOption } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { forwardRef, useState } from 'react';

import { useApiClient } from './api-context';
import { runRequest } from './request';
import { type PagedOption, PagedSelect, type PagedSelectProps } from './select';

type Partner = components['schemas']['Partner'];
type PartnerRole = 'CUSTOMER' | 'SUPPLIER' | 'SUBCONTRACTOR' | 'DISPOSAL' | 'OTHER';

export const PARTNER_SELECT_PAGE_SIZE = 50;

export const partnerOptionLabel = (partner: { partnerCode: string; partnerName: string }): string =>
  `${partner.partnerCode} · ${partner.partnerName}`;

const optionLabel = (partner: Partner): string =>
  partner.isActive
    ? partnerOptionLabel(partner)
    : `${partnerOptionLabel(partner)}${messages.common.reference.inactiveSuffix}`;

export interface PartnerSelectProps extends Omit<
  PagedSelectProps,
  'queryKey' | 'fetchPage' | 'onOptionChange'
> {
  includeInactive?: boolean;
  roleTypeCode?: PartnerRole;
}

export const PartnerSelect = forwardRef<HTMLButtonElement, PartnerSelectProps>(
  function PartnerSelect({ includeInactive = false, roleTypeCode, selectedOption, ...rest }, ref) {
    const { client } = useApiClient();
    const [picked, setPicked] = useState<SelectOption | null>(null);

    const value = rest.value ?? null;
    const partnerId = value !== null && /^\d+$/.test(value) ? Number(value) : null;
    const given =
      selectedOption?.value === value ? selectedOption : picked?.value === value ? picked : null;
    const known = given !== null && given !== undefined;
    const byId = useQuery({
      queryKey: ['partner-select', 'by-id', partnerId],
      enabled: partnerId !== null && !known,
      queryFn: async ({ signal }) => {
        const data = await runRequest(() =>
          client.GET('/mdm/partners/{partnerId}', {
            params: { path: { partnerId: partnerId ?? 0 } },
            signal,
          }),
        );
        return { value: String(data.partnerId), label: optionLabel(data) };
      },
    });
    const resolved = known ? given : (byId.data ?? null);

    return (
      <PagedSelect
        {...rest}
        ref={ref}
        fitValue
        selectedOption={resolved}
        queryKey={['partner-select', includeInactive, roleTypeCode ?? '']}
        onOptionChange={(option) => setPicked({ value: option.value, label: option.label })}
        fetchPage={async (q, page) => {
          const data = await runRequest(() =>
            client.GET('/mdm/partners', {
              params: {
                query: {
                  ...(q === '' ? {} : { q }),
                  ...(roleTypeCode === undefined ? {} : { roleTypeCode }),
                  ...(includeInactive ? { includeInactive: true } : {}),
                  page,
                  size: PARTNER_SELECT_PAGE_SIZE,
                },
              },
            }),
          );
          return {
            options: data.items.map((partner): PagedOption => ({
              value: String(partner.partnerId),
              label: optionLabel(partner),
              data: partner,
            })),
            total: data.page.total,
          };
        }}
      />
    );
  },
);
