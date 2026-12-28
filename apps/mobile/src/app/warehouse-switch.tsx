import { Badge, Dialog, Icon } from '@crefle/web-ui';
import { WAREHOUSE_HEADER, type ManagedWarehouse, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';

import { useApiClient } from '../patterns/api-context';
import { runRequest } from '../patterns/request';
import { leaveWith } from '../patterns/unsaved-guard';
import { useWarehouseChoice } from '../patterns/warehouse-choice';
import { visibleScreens } from './home-menu';
import { countOf } from './work-counts';
import '../patterns/item-sheet.css';
import './warehouse-switch.css';

type Counts = components['schemas']['TerminalWorkCounts'];

const t = messages.common.shell.warehouseSwitch;

const WarehouseSheet = ({ onClose }: { onClose: () => void }) => {
  const { client } = useApiClient();
  const { managed, currentId, change } = useWarehouseChoice();
  const navigate = useNavigate();
  const counts = useQueries({
    queries: managed.map((each: ManagedWarehouse) => ({
      queryKey: ['warehouse-switch-counts', each.warehouseId],
      staleTime: 0,
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/app/terminal-work-counts', {
            headers: { [WAREHOUSE_HEADER]: String(each.warehouseId) },
            signal,
          }),
        ) as Promise<Counts>,
    })),
  });

  return (
    <Dialog open onClose={onClose} title={t.title} size="sm" className="item-sheet">
      <ul className="warehouse-switch__list">
        {managed.map((each, index) => {
          const isCurrent = each.warehouseId === currentId;
          const left = visibleScreens({ typeCode: each.warehouseTypeCode }).reduce(
            (sum, screen) =>
              sum + (countOf(screen, counts[index]?.data, each.warehouseTypeCode) ?? 0),
            0,
          );

          return (
            <li key={each.warehouseId}>
              <button
                type="button"
                className="warehouse-switch__row"
                aria-current={isCurrent || undefined}
                onClick={() => {
                  onClose();
                  if (isCurrent) return;
                  leaveWith(() => {
                    void navigate('/screens');
                    change(each.warehouseId);
                  });
                }}
              >
                <span className="warehouse-switch__text">
                  <strong>{each.warehouseCode}</strong>
                  <span>{each.warehouseName}</span>
                </span>
                {left === 0 ? null : <Badge count={left} max={99} tone="primary" />}
                <Icon
                  name="check"
                  size={24}
                  className="warehouse-switch__check"
                  data-on={isCurrent || undefined}
                />
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
};

export const WarehouseSwitch = ({ current }: { current: string }) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="mobile-shell__warehouse warehouse-switch"
        aria-label={t.open(current)}
        onClick={() => {
          setOpen(true);
        }}
      >
        <Icon name="warehouse" size={16} />
        <span>{current}</span>
        <Icon name="expand_more" size={16} />
      </button>
      {open
        ? createPortal(
            <WarehouseSheet
              onClose={() => {
                setOpen(false);
              }}
            />,
            document.querySelector('.mobile-shell') ?? document.body,
          )
        : null}
    </>
  );
};
