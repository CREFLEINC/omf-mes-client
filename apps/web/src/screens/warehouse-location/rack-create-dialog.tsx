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
  invalidateLayoutAfterLocationWrite,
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
  /** 랙을 달 구역(고칠 때는 그 랙의 구역). null 이면 닫힌다. */
  zone: Location | null;
  /** 고칠 랙 — 있으면 수정, 없으면 추가(사용자 지시 2026-10-29: 랙을 다시 누르면 층 · 셀 수를 고친다). */
  rack?: Location | null;
  warehouseId: number;
  /** 어느 창고의 랙인지 — 「창고코드 · 창고명」. */
  warehouseLabel?: string;
  /** 고른 창고의 위치 전체 — 쓰는 코드를 여기서 본다. */
  items: readonly Location[];
  onClose: () => void;
  /** 다 저장했을 때 — 화면이 구역과 랙을 펼친다. */
  onCreated: (zoneId: number, rackId: number) => void;
  /** 고칠 때 배치 표 아래에 두는 라벨(사용자 지시 2026-10-29). */
  labelSlot?: ReactNode;
  /**
   * 층 없는 랙(맨 아래 위치)의 보관 품목(#1673) — 층을 0 으로 두는 동안만 보이고, 저장은 별칭 다음에 잇는다.
   * 층을 더하면 맨 아래가 아니게 되므로 칸을 거두고 품목은 보내지 않는다.
   */
  leafItems?: RackLeafItems | null;
  /** 고칠 때 랙 삭제(밑의 층 · 셀까지). */
  onDelete?: (() => void) | undefined;
  /** 고칠 때 사용 중지 · 다시 사용 — 랙 단위로 끈다(사용자 지시 2026-10-29). 확인은 화면이 띄운다. */
  onToggleActive?: (() => void) | undefined;
  isActive?: boolean;
}

export interface RackLeafItems {
  /** 보관 품목 칸 — 저장하는 동안은 잠근다. */
  slot: (disabled: boolean) => ReactNode;
  /** 받은 목록이나 「지정 품목만 받기」를 고쳤나(피처 009). */
  changed: boolean;
  /** 「지정 품목만 받기」를 켜는데 지정 품목이 없나 — 서버도 거절하므로 보내지 않는다(피처 009). */
  invalid: boolean;
  /** 고친 목록 · 옵션을 보낸다. 실패하면 던진다. */
  save: () => Promise<void>;
}

type LocationCreate = components['schemas']['LocationCreate'];
type LocationRackCreate = components['schemas']['LocationRackCreate'];

const t = messages.warehouseLocation;

/** 서버 한도(#875) — 넘으면 400 INVALID 다. */
const ALIAS_MAX_LENGTH = 200;

/** 표 칸에는 코드의 끝 마디만(`C01`) — 전체 코드는 칸에 올리면 보인다. */
const lastSegment = (code: string): string => code.slice(code.lastIndexOf('-') + 1);

const parseCount = (text: string, min: number, max: number): number | null => {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return value < min || value > max ? null : value;
};

/** 실패 사유 한 줄 — 서버 문구가 있으면 그것을 쓴다. */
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

/**
 * 랙 추가 — 랙 하나와 그 밑의 층 · 셀을 함께 만든다(사용자 지시 2026-10-29). 행이 층, 열이 층마다 셀이고 표로 미리 보인다.
 *
 * 서버의 랙 한 번에 만들기(POST /mdm/locations:rack, 위치 ③)가 들어오기 전이라 랙 → 층 → 셀을 한 건씩 차례로 등록한다.
 * 중간에 실패하면 멈추고 만든 건수를 알린다. 이미 만든 랙은 기억해 두어 다시 누르면 그 랙의 남은 층 · 셀만 만든다.
 */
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
  /* 고칠 때는 별칭을 고칠 잠금 토큰(ETag)이 상세에 있다. */
  const detail = useLocationDetail(editRack?.locationId ?? null);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const [aliasText, setAliasText] = useState('');
  const [levelText, setLevelText] = useState('1');
  const [cellText, setCellText] = useState('1');
  /** 실패 뒤 다시 누를 때 쓰는 이미 만든 랙 — 랙을 두 번 만들지 않게. */
  const [createdRack, setCreatedRack] = useState<Location | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  /* 다른 구역 · 랙으로 열면 칸을 처음 값으로 — 고칠 때는 그 랙의 지금 별칭 · 층 수 · 셀 수로 — 되돌린다. */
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
    /* 고칠 때는 지금 모양 그대로(층 · 셀 없는 랙은 0, #1673) — 새 랙은 1 × 1 에서 시작한다. */
    setLevelText(String(current === null ? 1 : current.levelCount));
    setCellText(String(current === null ? 1 : current.cellCount));
    setCreatedRack(editRack);
    setFailure(null);
    setProgress(null);
  }

  /*
   * 층 · 셀 모두 0 이상 — 서버 한도(위치 ③b · 서버 #1105)와 같다. 층 0 이면 랙이 맨 아래 위치이고, 그때 셀은 둘 수 없어
   * 0 으로 보낸다(층 0 · 셀 1 이상은 서버가 400 으로 거절한다). 셀 칸은 잠근다.
   */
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

  /* 만들 랙 — 이미 만든 것이 있으면 그것, 아니면 서버가 발행할 코드를 미리 지어 보인 새 랙(번호 0). */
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
  /* 이미 만든 랙이면 새로 받은 목록에서 그 밑을 본다. 새 랙이면 밑이 비어 있다. */
  const plan =
    rack === null || levelCount === null || cellCount === null
      ? []
      : planRackLayout(rack, items, levelCount, cellCount);
  /* 줄이면 넘치는 층 · 셀을 지운다 — 고칠 때만(새 랙은 밑이 비어 있다). */
  const removals =
    editRack === null || levelCount === null || cellCount === null
      ? []
      : planRackRemovals(editRack, items, levelCount, cellCount);
  const grid = rack === null ? [] : rackLayoutGrid(rack, items, plan, removals);
  const columnCount = Math.max(0, ...grid.map((row) => row.cells.length));
  /** 셀 없이 층까지만 — 층이 맨 아래 위치가 된다(서버 위치 ③b). */
  const levelOnly = cellCount === 0;
  /* 이미 있는 랙(고칠 때 · 만든 뒤 별칭에서 멈췄을 때)의 별칭이 바뀌었나. */
  const aliasChanged = createdRack !== null && alias !== (createdRack.aliasName?.trim() ?? '');
  /* 층 없이 남는 랙만 보관 품목을 둔다(#1673). */
  const shownItems = editRack !== null && levelCount === 0 ? leafItems : null;
  const itemsChanged = shownItems?.changed === true;
  /* 새 랙은 서버가 한 번에 만든다(+ 별칭). 고칠 때는 별칭 · 품목 · 지우기 · 만들기를 하나씩. */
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
    /* 코드는 서버가 발행한다(위치 ③a) — 미리 지은 코드는 별칭이 없을 때의 위치명으로만 쓴다. */
    const body: LocationCreate = {
      warehouseId,
      parentLocationId,
      /* 별칭이 이름이다(사용자 지시 2026-10-29). */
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

  /** 별칭 고치기 — 잠금 토큰은 상세 조회가 남긴다. 새로 만든 랙은 상세를 한 번 받아 토큰을 얻는다. */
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
        /* 새 랙 — 랙 · 층 · 셀을 서버가 한 번에 만든다(위치 ③b). 하나라도 틀리면 하나도 안 만든다. */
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
        /* 줄이기 — 쓰인 위치가 섞였으면 서버가 거절하고(400 STATE_LOCKED) 여기서 멈춘다. */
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
      // 창고 배치도 화면의 배치 · 위치 목록도 함께 무효화한다(omf-all-around#388).
      invalidateLayoutAfterLocationWrite(queryClient);
    }
  };

  /** 칸 하나의 모양 — 고칠 때 새로 생길 칸 · 지울 칸을 가른다. 추가할 때는 모두 새 칸이라 가르지 않는다. */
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
          {/* 지우기 · 끄기는 왼쪽에 따로 — 저장과 섞이지 않게. */}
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
                        {/* 셀이 0 이면 층이 맨 아래 위치다 — 층 자체를 칸으로 보인다. */}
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
