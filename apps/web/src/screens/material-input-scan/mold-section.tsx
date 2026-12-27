import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { PuChip, PuSection } from '../../patterns/pop-uniform';
import { runRequest } from '../../patterns/request';
import { ItemCell } from './item-cell';

const t = messages.materialInputScan.mold;

export const MoldSection = ({ moldId, isMounted }: { moldId: number; isMounted: boolean }) => {
  const { client } = useApiClient();
  const mold = useQuery({
    queryKey: ['material-input-scan', 'mold', moldId],
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/mdm/molds/{moldId}', { params: { path: { moldId } }, signal })),
  }).data?.mold;

  return (
    <PuSection title={t.title} className="mi-mold" bodyClassName="mi-table-body" grow={false}>
      <div className="pu-scroll table">
        <div className="pu-scroll-view">
          <table className="pu-table lg" aria-label={t.title}>
            <colgroup>
              <col style={{ width: '46%' }} />
              <col style={{ width: '22%' }} />
              <col style={{ width: '32%' }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{t.name}</th>
                <th scope="col">{t.cavity}</th>
                <th scope="col">{t.state}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  {mold === undefined ? (
                    '-'
                  ) : (
                    <ItemCell code={mold.moldCode} name={mold.moldName} />
                  )}
                </td>
                <td className="num">{mold?.activeCavityCount ?? '-'}</td>
                <td className="mid">
                  <PuChip tone={isMounted ? 'ok' : 'warn'}>
                    {isMounted ? t.mounted : t.toScan}
                  </PuChip>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </PuSection>
  );
};
