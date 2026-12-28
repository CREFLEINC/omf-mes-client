import { useQueries, useQuery } from '@tanstack/react-query';
import { AlertBanner, Button, SkeletonText } from '@crefle/web-ui';
import { Link } from 'react-router';
import { messages } from '@omf-mes/i18n';
import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';
import { UsageChip } from '../../../patterns/usage-chip';
import { useWorkOrderEquipment } from '../../work-order/resource-queries';
import type { OrderWorkOrder } from './queries';
import type { SectionCheck } from './release-checks';

const c = messages.erpWorkOrderFlow.process.release.checks;
const tt = messages.erpWorkOrderFlow.process.release.view.terminals;

type TerminalDirectory = ReturnType<typeof useTerminalDirectory>;

const TRACKING_SYSTEM = 'TRACKING_SYSTEM';

export const useTerminalDirectory = (plantId: number | null | undefined) => {
  const { client } = useApiClient();
  const known = plantId != null;
  const terminals = useQuery({
    queryKey: ['release-terminal-connections', plantId ?? 0],
    enabled: known,
    queryFn: ({ signal }) =>
      fetchAllPages(async (page, size) =>
        runRequest(() =>
          client.GET('/mdm/terminals', {
            params: { query: { plantId: plantId ?? 0, includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });
  const candidates = (terminals.data?.items ?? []).filter((row) => row.plantId === plantId);
  const processTerminals = candidates.filter((row) => row.terminalTypeCode !== TRACKING_SYSTEM);
  const configs = useQueries({
    queries: processTerminals.map((terminal) => ({
      queryKey: ['release-terminal-processes', terminal.terminalId],
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/mdm/terminals/{terminalId}/processes', {
            params: { path: { terminalId: terminal.terminalId } },
            signal,
          }),
        ),
    })),
  });
  return {
    known,
    loading: known && (terminals.isPending || configs.some((query) => query.isPending)),
    incomplete:
      terminals.isError ||
      configs.some((query) => query.isError) ||
      terminals.data?.truncated === true,
    configFailedOf: (terminalId: number): boolean =>
      configs[processTerminals.findIndex((row) => row.terminalId === terminalId)]?.isError === true,
    refresh: () => {
      void terminals.refetch();
      configs.forEach((query) => void query.refetch());
    },
    linksOf: (workOrder: OrderWorkOrder) =>
      candidates.flatMap((terminal) => {
        if (terminal.terminalTypeCode === TRACKING_SYSTEM)
          return [{ terminal, process: undefined, sameEquipment: false }];
        const process = configs[
          processTerminals.findIndex((row) => row.terminalId === terminal.terminalId)
        ]?.data?.items.find((row) => row.processId === workOrder.processId);
        const sameEquipment =
          workOrder.plannedEquipmentId != null &&
          terminal.equipmentId === workOrder.plannedEquipmentId;
        return sameEquipment || process ? [{ terminal, process, sameEquipment }] : [];
      }),
  };
};

export const TERMINAL_SCREEN_PATH = '/system/terminal-process-map';

const terminalStatusText = (statusCode: string): string =>
  statusCode === 'RUNNING' ? tt.running : statusCode === 'STOPPED' ? tt.stopped : statusCode;

export const terminalCheckOf = (
  directory: TerminalDirectory,
  workOrder: OrderWorkOrder,
): SectionCheck | undefined => {
  if (!directory.known) return undefined;
  if (directory.loading) return { state: 'pending', summary: [c.pending] };
  const links = directory.linksOf(workOrder);
  const activeLinks = links.filter(({ terminal }) => terminal.isActive);
  if (activeLinks.length > 0) {
    return {
      state: directory.incomplete ? 'warn' : 'ok',
      summary: [
        c.terminalCount(activeLinks.length),
        ...activeLinks.map(
          ({ terminal }) => `${terminal.terminalCode} ${terminalStatusText(terminal.statusCode)}`,
        ),
      ],
    };
  }
  if (directory.incomplete) return { state: 'warn', summary: [], alerts: [c.failed] };
  if (links.length > 0) {
    return { state: 'warn', summary: [], alerts: [c.terminalInactiveOnly(links.length)] };
  }
  return {
    state: 'warn',
    summary: [],
    alerts: [workOrder.processId == null ? c.terminalUnknown : c.terminalNone],
  };
};

export const TerminalConnections = ({
  plantId,
  workOrder,
  plain = false,
}: {
  plantId: number;
  workOrder: OrderWorkOrder;
  plain?: boolean;
}) => {
  const equipment = useWorkOrderEquipment(workOrder.plannedEquipmentId ?? null);
  const directory = useTerminalDirectory(plantId);
  const refresh = () => {
    directory.refresh();
    if (workOrder.plannedEquipmentId != null) void equipment.refetch();
  };
  const { loading, incomplete } = directory;
  const links = directory.linksOf(workOrder);
  const empty = plain && !loading && links.length === 0;
  const target = (
    <dl className="erp-wo-terminal-target">
      <div>
        <dt>{tt.operation}</dt>
        <dd>{workOrder.operationName || tt.operationUnknown}</dd>
      </div>
      <div>
        <dt>{tt.equipment}</dt>
        <dd>
          {workOrder.plannedEquipmentId == null
            ? tt.unassigned
            : equipment.data
              ? `${equipment.data.equipmentName} (${equipment.data.equipmentCode})`
              : equipment.isError
                ? tt.equipmentFailed
                : tt.equipmentLoading}
        </dd>
      </div>
    </dl>
  );
  return (
    <section
      className={`erp-wo-terminal-connections${plain ? ' is-plain' : ''}`}
      aria-label={tt.title}
    >
      {(!plain || empty) && (
        <div className="section-heading-row">
          {!plain && <h3 className="section-title">{tt.title}</h3>}
          {empty && target}
          {empty && !incomplete && workOrder.processId != null && (
            <span className="erp-wo-terminal-actions">
              <Link
                className="action-link-button"
                to={TERMINAL_SCREEN_PATH}
                target="_blank"
                rel="noreferrer"
              >
                {c.openTerminals}
              </Link>
            </span>
          )}
        </div>
      )}
      {!plain && target}
      {!plain && workOrder.processId == null && (
        <p className="field-note">{tt.processLinkUnknown}</p>
      )}
      {loading ? (
        <SkeletonText lines={2} />
      ) : (
        <>
          {incomplete && <AlertBanner variant="warning">{tt.incomplete}</AlertBanner>}
          {links.length > 0 ? (
            <div className="erp-wo-terminal-table">
              <table>
                <caption>{tt.caption}</caption>
                <thead>
                  <tr>
                    {tt.columns.map((title) => (
                      <th key={title}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {links.map(({ terminal, process }) => (
                    <tr key={terminal.terminalId}>
                      <td>{terminal.terminalCode}</td>
                      <td data-align="center">
                        {terminal.terminalTypeCode === 'POP'
                          ? tt.pop
                          : terminal.terminalTypeCode === 'MOBILE'
                            ? tt.mobile
                            : terminal.terminalTypeCode === TRACKING_SYSTEM
                              ? tt.tracking
                              : terminal.terminalTypeCode}
                      </td>
                      <td>
                        {terminal.equipmentId == null
                          ? messages.erpWorkOrderFlow.process.release.unassigned
                          : terminal.equipmentName
                            ? `${terminal.equipmentName} (${terminal.equipmentCode ?? tt.codeUnknown})`
                            : tt.equipmentUnknown}
                      </td>
                      <td>
                        {terminal.terminalTypeCode === TRACKING_SYSTEM ? (
                          tt.plantWide
                        ) : process ? (
                          <>
                            <span>{process.processName || workOrder.operationName}</span>
                            <small>
                              {[
                                process.canStartWork && tt.canStartWork,
                                process.canCompleteWork && tt.canCompleteWork,
                                process.canInputMaterial && tt.canInputMaterial,
                                process.canInputResult && tt.canInputResult,
                                process.canInputInspection && tt.canInputInspection,
                              ]
                                .filter(Boolean)
                                .join(', ') || tt.noPermission}
                            </small>
                          </>
                        ) : workOrder.processId == null ? (
                          messages.erpWorkOrderFlow.process.release.view.needsCheck
                        ) : directory.configFailedOf(terminal.terminalId) ? (
                          tt.loadFailed
                        ) : (
                          tt.notLinked
                        )}
                      </td>
                      <td>
                        <UsageChip isActive={terminal.isActive} /> /{' '}
                        {terminalStatusText(terminal.statusCode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            !plain &&
            !incomplete &&
            workOrder.processId != null && <p className="empty-line">{tt.empty}</p>
          )}
        </>
      )}
      <div className="erp-wo-terminal-foot">
        <Button size="sm" variant="text" onClick={refresh}>
          {tt.refresh}
        </Button>
      </div>
    </section>
  );
};
