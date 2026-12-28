import { AlertBanner, Button, Dialog, Icon, TextField, useToast } from '@crefle/web-ui';
import { type components, createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import type { LocationLevelCode } from '../../patterns/location-level';
import { runRequest, toApiError } from '../../patterns/request';
import { issueLocationCode } from './location-code';
import { DialogSection, LocationFacts, LocationIdentity } from './location-identity';
import { locationAliasOrCode, locationToFormValues, toLocationUpdate } from './mappers';
import {
  locationDetailPath,
  invalidateOtherScreensAfterLocationWrite,
  locationKeys,
  useLocationDetail,
} from './queries';
import {
  currentRackLayout,
  planRackLayout,
  planRackRemovals,
  RACK_LAYOUT_MAX_CELLS,
  RACK_LAYOUT_MAX_LEVELS,
  rackLayoutGrid,
} from './rack-layout';
import type { Location } from './types';

export interface RackCreateDialogProps {
  zone: Location | null;
  rack?: Location | null;
  warehouseId: number;
  warehouseLabel?: string;
  items: readonly Location[];
  onClose: () => void;
  onCreated: (zoneId: number, rackId: number) => void;
  labelSlot?: ReactNode;
  leafItems?: RackLeafItems | null;
  onDelete?: (() => void) | undefined;
  onToggleActive?: (() => void) | undefined;
  isActive?: boolean;
}

export interface RackLeafItems {
  slot: (disabled: boolean) => ReactNode;
  changed: boolean;
  invalid: boolean;
  save: () => Promise<void>;
}

type LocationCreate = components['schemas']['LocationCreate'];
type LocationRackCreate = components['schemas']['LocationRackCreate'];

const t = messages.warehouseLocation;

const ALIAS_MAX_LENGTH = 200;

const lastSegment = (code: string): string => code.slice(code.lastIndexOf('-') + 1);

const parseCount = (text: string, min: number, max: number): number | null => {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return value < min || value > max ? null : value;
};

const failureReason = (error: unknown): string => {
  const apiError = toApiError(error);
  switch (apiError.kind) {
    case 'validation':
    case 'stateLocked':
      return apiError.errors[0]?.message ?? messages.httpError.title;
    case 'conflict':
      return apiError.message;
    case 'http':
      return apiError.message ?? messages.httpError.title;
    case 'network':
      return messages.httpError.offline;
  }
};

export const RackCreateDialog = ({
  zone,
  rack: editRack = null,
  warehouseId,
  warehouseLabel = '',
  items,
  onClose,
  onCreated,
  labelSlot,
  leafItems = null,
  onDelete,
  onToggleActive,
  isActive = true,
}: RackCreateDialogProps) => {
  const { client, etags } = useApiClient();
  const detail = useLocationDetail(editRack?.locationId ?? null);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const [aliasText, setAliasText] = useState('');
  const [levelText, setLevelText] = useState('1');
  const [cellText, setCellText] = useState('1');
  const [createdRack, setCreatedRack] = useState<Location | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const openKey =
    zone === null
      ? null
      : editRack === null
        ? `zone:${String(zone.locationId)}`
        : `rack:${String(editRack.locationId)}`;
  const current = editRack === null ? null : currentRackLayout(editRack, items);
  if (openKey !== null && openedFor !== openKey) {
    setOpenedFor(openKey);
    setAliasText(editRack?.aliasName ?? '');
    setLevelText(String(current === null ? 1 : current.levelCount));
    setCellText(String(current === null ? 1 : current.cellCount));
    setCreatedRack(editRack);
    setFailure(null);
    setProgress(null);
  }

  const minLevels = 0;
  const levelCount = parseCount(levelText, minLevels, RACK_LAYOUT_MAX_LEVELS);
  const rackOnly = levelCount === 0;
  const cellCount = rackOnly ? 0 : parseCount(cellText, 0, RACK_LAYOUT_MAX_CELLS);
  const levelError =
    levelCount === null ? t.rackLayout.countInvalid(minLevels, RACK_LAYOUT_MAX_LEVELS) : undefined;
  const cellError =
    cellCount === null ? t.rackLayout.countInvalid(0, RACK_LAYOUT_MAX_CELLS) : undefined;
  const alias = aliasText.trim();
  const aliasError =
    alias.length > ALIAS_MAX_LENGTH ? t.validation.aliasTooLong(ALIAS_MAX_LENGTH) : undefined;

  const rackCode =
    createdRack?.locationCode ?? (zone === null ? '' : issueLocationCode('RACK', zone, items));
  const rack: Location | null =
    zone === null
      ? null
      : (createdRack ?? {
          locationId: 0,
          warehouseId,
          parentLocationId: zone.locationId,
          locationCode: rackCode,
          locationName: alias === '' ? rackCode : alias,
          aliasName: alias === '' ? null : alias,
          isActive: true,
          locationLevelCode: 'RACK',
          isLeaf: true,
          systemRoleCode: null,
          hasItemRestriction: false,
          itemRestricted: false,
        });
  const plan =
    rack === null || levelCount === null || cellCount === null
      ? []
      : planRackLayout(rack, items, levelCount, cellCount);
  const removals =
    editRack === null || levelCount === null || cellCount === null
      ? []
      : planRackRemovals(editRack, items, levelCount, cellCount);
  const grid = rack === null ? [] : rackLayoutGrid(rack, items, plan, removals);
  const columnCount = Math.max(0, ...grid.map((row) => row.cells.length));
  const levelOnly = cellCount === 0;
  const aliasChanged = createdRack !== null && alias !== (createdRack.aliasName?.trim() ?? '');
  const shownItems = editRack !== null && levelCount === 0 ? leafItems : null;
  const itemsChanged = shownItems?.changed === true;
  const total =
    createdRack === null
      ? 1 + (alias === '' ? 0 : 1)
      : (aliasChanged ? 1 : 0) + (itemsChanged ? 1 : 0) + removals.length + plan.length;
  const detailPending = editRack !== null && detail.data === undefined;
  const saving = progress !== null;
  const invalid =
    levelError !== undefined ||
    cellError !== undefined ||
    aliasError !== undefined ||
    (itemsChanged && shownItems?.invalid === true);

  const close = () => {
    if (saving) return;
    setOpenedFor(null);
    onClose();
  };

  const post = async (
    level: LocationLevelCode,
    parentLocationId: number,
    locationCode: string,
    name: string | null,
  ): Promise<Location> => {
    const body: LocationCreate = {
      warehouseId,
      parentLocationId,
      locationName: name ?? locationCode,
      aliasName: name,
      locationLevelCode: level,
    };
    return runRequest(() =>
      client.POST('/mdm/locations', {
        params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
        body,
      }),
    );
  };

  const putAlias = async (target: Location): Promise<void> => {
    const path = locationDetailPath(target.locationId);
    const stored =
      editRack !== null && detail.data !== undefined
        ? detail.data.location
        : (
            await runRequest(() =>
              client.GET('/mdm/locations/{locationId}', {
                params: { path: { locationId: target.locationId } },
              }),
            )
          ).location;
    await runRequest(() =>
      client.PUT('/mdm/locations/{locationId}', {
        params: {
          path: { locationId: stored.locationId },
          header: {
            'Idempotency-Key': createIdempotencyKey(),
            'If-Match': etags.ifMatch(path) ?? '',
          },
        },
        body: toLocationUpdate({ ...locationToFormValues(stored), aliasName: aliasText }, stored),
      }),
    );
  };

  const save = async () => {
    if (zone === null || rack === null || invalid || levelCount === null || cellCount === null) {
      return;
    }
    setFailure(null);
    let done = 0;
    const step = () => {
      done += 1;
      setProgress({ done, total });
    };
    setProgress({ done, total });
    let target = createdRack;

    try {
      if (target === null) {
        const body: LocationRackCreate = {
          parentLocationId: zone.locationId,
          levelCount,
          cellCountPerLevel: cellCount,
        };
        target = await runRequest(() =>
          client.POST('/mdm/locations:rack', {
            params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
            body,
          }),
        );
        setCreatedRack(target);
        step();
        if (alias !== '') {
          await putAlias(target);
          step();
        }
      } else {
        if (aliasChanged) {
          await putAlias(target);
          step();
        }
        if (itemsChanged && shownItems !== null) {
          await shownItems.save();
          step();
        }
        for (const removal of removals) {
          await runRequest(() =>
            client.DELETE('/mdm/locations/{locationId}', {
              params: {
                path: { locationId: removal.locationId },
                header: { 'Idempotency-Key': createIdempotencyKey() },
              },
            }),
          );
          step();
        }
        const createdLevels = new Map<string, number>();
        for (const entry of plan) {
          const parentId =
            entry.kind === 'LEVEL'
              ? target.locationId
              : (entry.parentLocationId ??
                (entry.parentCode === null ? undefined : createdLevels.get(entry.parentCode)));
          if (parentId === undefined) throw new Error('parent');
          const saved = await post(entry.kind, parentId, entry.locationCode, entry.locationName);
          if (entry.kind === 'LEVEL') createdLevels.set(entry.locationCode, saved.locationId);
          step();
        }
      }
      toast.show({
        variant: 'success',
        description: editRack === null ? messages.common.created : messages.common.saved,
      });
      setProgress(null);
      setOpenedFor(null);
      onCreated(zone.locationId, target.locationId);
      onClose();
    } catch (error) {
      setFailure(t.rackLayout.stopped(done, failureReason(error)));
      setProgress(null);
    } finally {
      await queryClient.invalidateQueries({ queryKey: locationKeys.all });
      invalidateOtherScreensAfterLocationWrite(queryClient);
    }
  };

  const cellClass = (entry: { isNew: boolean; isRemoved: boolean }): string | undefined =>
    entry.isRemoved ? 'is-removed' : editRack !== null && entry.isNew ? 'is-new' : undefined;

  return (
    <Dialog
      className={`location-dialog ${editRack === null ? 'dialog-icon-add' : 'dialog-icon-edit'}`}
      open={zone !== null}
      onClose={close}
      title={editRack === null ? t.dialog.createRackTitle : t.dialog.editRackTitle}
      size="lg"
      footer={
        <>
          {editRack !== null && (onDelete !== undefined || onToggleActive !== undefined) && (
            <div className="location-dialog-footer-start">
              {onDelete !== undefined && (
                <Button
                  variant="outlined"
                  className="location-danger-button"
                  leadingIcon={<Icon name="delete" size={18} />}
                  disabled={saving}
                  onClick={onDelete}
                >
                  {t.deleteLocation.confirm}
                </Button>
              )}
              {onToggleActive !== undefined && (
                <Button
                  variant="text"
                  className="location-state-button"
                  leadingIcon={<Icon name={isActive ? 'block' : 'restart_alt'} size={18} />}
                  disabled={saving || detailPending}
                  onClick={onToggleActive}
                >
                  {isActive ? messages.common.deactivate : t.actions.activate}
                </Button>
              )}
            </div>
          )}
          <Button variant="outlined" disabled={saving} onClick={close}>
            {messages.common.cancel}
          </Button>
          <Button
            disabled={invalid || total === 0 || saving || detailPending}
            loading={saving}
            onClick={() => void save()}
          >
            {saving && progress !== null
              ? t.rackLayout.saving(progress.done, progress.total)
              : messages.common.save}
          </Button>
        </>
      }
    >
      {failure !== null && <AlertBanner variant="error" title={failure} />}
      {zone !== null && (
        <div className="location-dialog-body rack-layout">
          <LocationIdentity
            subject={{ locationLevelCode: 'RACK', systemRoleCode: null }}
            code={rackCode}
            alias={aliasText}
            isActive={editRack === null ? undefined : isActive}
          />
          <LocationFacts
            facts={[
              ...(warehouseLabel === ''
                ? []
                : [{ label: t.fields.warehouse, value: warehouseLabel }]),
              { label: t.fields.parentLocation, value: locationAliasOrCode(zone) },
              {
                label: t.fields.aliasName,
                value: aliasText,
                error: aliasError,
                edit: {
                  onChange: setAliasText,
                  disabled: saving || (editRack === null && createdRack !== null),
                },
              },
            ]}
          />

          <DialogSection title={t.dialog.sections.layout}>
            <div className="form-grid rack-layout-counts">
              <TextField
                label={t.rackLayout.levelCount}
                placeholder={t.rackLayout.levelCountPlaceholder}
                required
                inputMode="numeric"
                value={levelText}
                onChange={(event) => setLevelText(event.target.value)}
                disabled={saving}
                error={levelError}
              />
              <TextField
                label={t.rackLayout.cellCount}
                placeholder={t.rackLayout.cellCountPlaceholder}
                required={!rackOnly}
                inputMode="numeric"
                value={rackOnly ? '0' : cellText}
                onChange={(event) => setCellText(event.target.value)}
                disabled={saving || rackOnly}
                error={cellError}
              />
            </div>
            {grid.length > 0 && (
              <div className="rack-layout-grid-wrap">
                <table className="rack-layout-grid" aria-label={t.rackLayout.previewLabel}>
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="rack-layout-visually-hidden">
                          {t.rackLayout.levelHeader}
                        </span>
                      </th>
                      {Array.from({ length: levelOnly ? 0 : columnCount }, (_, index) => (
                        <th key={index} scope="col">
                          {t.rackLayout.columnHeader(index + 1)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {grid.map((row) => (
                      <tr key={row.locationCode}>
                        <th scope="row">{t.rackLayout.rowHeader(row.levelNo)}</th>
                        {levelOnly && (
                          <td
                            title={row.locationCode}
                            className={cellClass(row)}
                            data-align="center"
                          >
                            {lastSegment(row.locationCode)}
                          </td>
                        )}
                        {Array.from({ length: columnCount }, (_, index) => {
                          const cell = row.cells[index];
                          return cell === undefined ? (
                            <td key={index} className="is-empty" />
                          ) : (
                            <td
                              key={cell.locationCode}
                              title={cell.locationCode}
                              className={cellClass(cell)}
                              data-align="center"
                            >
                              {lastSegment(cell.locationCode)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </DialogSection>
          {shownItems?.slot(saving)}
          {editRack !== null && labelSlot}
        </div>
      )}
    </Dialog>
  );
};
