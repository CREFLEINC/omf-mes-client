import { Icon } from '@crefle/web-ui';
import { WAREHOUSE_HEADER, type ManagedWarehouse } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useIsMutating, useQueries } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useApiClient } from './api-context';
import { usePopIdentity } from './pop-identity';
import { PuConfirm } from './pop-uniform';
import { useWarehouseHold } from './pop-warehouse-hold';
import { popWorkWarehouse } from './pop-work-warehouse';
import { runRequest } from './request';
import './pop-warehouse-switch.css';

const t = messages.popChrome.header.warehouseSwitch;

export const popWarehouseSwitchKeys = { all: ['pop-warehouse-switch'] as const };

export const PopWarehouseSwitch = ({
  warehouses,
  title,
  children,
}: {
  warehouses: readonly ManagedWarehouse[];
  title: string;
  children: ReactNode;
}) => {
  const { client } = useApiClient();
  const { warehouseId, defaultWarehouseId, workerNo } = usePopIdentity();
  const hold = useWarehouseHold();
  const isSending = useIsMutating() > 0;
  const isBlocked = hold === 'running' || isSending;
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<ManagedWarehouse | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const counts = useQueries({
    queries: warehouses.map((each) => ({
      queryKey: [...popWarehouseSwitchKeys.all, each.warehouseId],
      enabled: open,
      staleTime: 0,
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/logistics/picking-orders', {
            params: {
              query: { statusCode: 'REGISTERED', warehouseId: each.warehouseId, page: 1, size: 1 },
            },
            headers: { [WAREHOUSE_HEADER]: String(each.warehouseId) },
            signal,
          }),
        ),
    })),
  });

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const change = (to: ManagedWarehouse): void => {
    setAsking(null);
    if (to.warehouseId === defaultWarehouseId) popWorkWarehouse.clear();
    else popWorkWarehouse.choose(to.warehouseId, workerNo);
  };

  const pick = (to: ManagedWarehouse): void => {
    setOpen(false);
    if (to.warehouseId === warehouseId) return;
    if (hold === 'unsaved') setAsking(to);
    else change(to);
  };

  return (
    <div className="pop-warehouse-switch pop-nav-top__warehouse" ref={rootRef}>
      <button
        type="button"
        className="pop-nav-top__chip pop-nav-top__warehouse pop-warehouse-switch__button"
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open && !isBlocked}
        disabled={isBlocked}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {children}
        <Icon name="expand_more" size={18} />
      </button>
      {open && !isBlocked && (
        <div className="pop-warehouse-switch__menu" role="listbox" aria-label={t.title}>
          <div className="pop-warehouse-switch__head">
            <span>{t.title}</span>
            <span>{t.requests}</span>
          </div>
          {warehouses.map((each, index) => (
            <button
              key={each.warehouseId}
              type="button"
              role="option"
              aria-selected={each.warehouseId === warehouseId}
              className="pop-warehouse-switch__option"
              onClick={() => {
                pick(each);
              }}
            >
              <Icon name="check" size={18} />
              <strong>{each.warehouseCode}</strong>
              <span>{each.warehouseName}</span>
              <b>{counts[index]?.data?.page.total ?? ''}</b>
            </button>
          ))}
        </div>
      )}
      {asking !== null && (
        <PuConfirm
          title={t.ask(asking.warehouseCode)}
          cancelLabel={t.cancel}
          confirmLabel={t.proceed}
          onCancel={() => {
            setAsking(null);
          }}
          onConfirm={() => {
            change(asking);
          }}
        >
          {t.loss}
        </PuConfirm>
      )}
    </div>
  );
};
