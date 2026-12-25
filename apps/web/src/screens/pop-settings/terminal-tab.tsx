import { LOCALES, activeLocale, messages, named, type Locale } from '@omf-mes/i18n';
import { useState } from 'react';

import { quitPopScreen } from '../../patterns/pop-screen-nav';

import { LOCALE_CHOICE, LOCALE_NAMES, rememberLocale } from '../../patterns/locale-preference';
import { localizedLabel } from '../../patterns/localized-label';
import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopRegistration } from '../../patterns/pop-registration';
import { PcSelect } from '../../patterns/pop-pc';
import { PopSelect } from '../../patterns/pop-select';
import {
  POP_VIEW_MODES,
  popViewMode,
  rememberPopViewMode,
  type PopViewMode,
} from '../../patterns/pop-view-mode';
import { usePopWarehouses, type PopWarehouse } from '../../patterns/pop-terminal-warehouse';
import { PuButton, PuConfirm, PuKv, PuNote, PuSection, PuSeg } from '../../patterns/pop-uniform';
import { ServerSettings } from './server-settings';
import { VersionSection } from './version-section';
import { localName } from '../../patterns/master-name';

const t = messages.popChrome.settingsScreen.terminal;
const settingsText = messages.popChrome.settingsScreen;
const exitText = messages.popChrome.exit;

const NONE = 'none';

const labelOf = (warehouse: PopWarehouse): string =>
  named(warehouse.warehouseName, warehouse.warehouseCode);

export const selectableWarehouses = (
  warehouses: readonly PopWarehouse[],
  currentId: number | null,
): PopWarehouse[] =>
  warehouses
    .filter((warehouse) => !warehouse.isExternal || warehouse.warehouseId === currentId)
    .sort((left, right) => left.warehouseCode.localeCompare(right.warehouseCode));

export const TerminalTab = ({ hasKeypad = true }: { hasKeypad?: boolean }) => {
  const { terminal, restart } = usePopRegistration();

  return (
    <TerminalSettings
      terminalCode={terminal?.terminalCode ?? null}
      terminalTypeCode={terminal?.terminalTypeCode ?? null}
      onReRegister={restart}
      hasKeypad={hasKeypad}
    />
  );
};

const reloadPage = (): void => {
  globalThis.location.reload();
};

export const TerminalSettings = ({
  terminalCode,
  terminalTypeCode,
  onReRegister,
  hasKeypad = true,
  reload = reloadPage,
}: {
  terminalCode: string | null;
  terminalTypeCode: string | null;
  onReRegister: () => void;
  hasKeypad?: boolean;
  reload?: () => void;
}) => {
  const { terminalId, processes, equipment, workerNo, warehouseId = null } = usePopIdentity();
  const warehouses = usePopWarehouses(terminalId !== null);
  const [picked, setPicked] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState(() => popViewMode(warehouseId));
  const [isExitOpen, setExitOpen] = useState(false);
  const isLocked = workerNo !== null;
  const current = warehouseId === null ? NONE : String(warehouseId);
  const value = picked ?? current;
  const options = selectableWarehouses(warehouses.data ?? [], warehouseId);
  const warehouseOptions = [
    { value: NONE, label: t.unset },
    ...options.map((warehouse) => ({
      value: String(warehouse.warehouseId),
      label: labelOf(warehouse),
    })),
  ];
  const currentLabel =
    warehouseId === null
      ? t.unset
      : (() => {
          const found = warehouses.data?.find((warehouse) => warehouse.warehouseId === warehouseId);
          return found === undefined ? `#${String(warehouseId)}` : labelOf(found);
        })();

  const processNames = (processes ?? [])
    .map((row) => localName(row.processName, row.processNameVi) ?? `#${String(row.processId)}`)
    .join(', ');

  return (
    <div className="settings-terminal">
      <PuSection title={t.infoTitle} className="settings-terminal__info">
        <PuKv
          items={[
            { label: t.code, value: terminalCode ?? '—' },
            { label: t.type, value: terminalTypeCode ?? '—' },
            { label: t.processes, value: processNames === '' ? t.none : processNames },
            {
              label: t.equipment,
              value:
                equipment === null
                  ? t.none
                  : named(
                      equipment.equipmentName,
                      equipment.equipmentCode ?? `#${String(equipment.equipmentId)}`,
                    ),
            },
          ]}
        />
        <div className="settings-terminal__locale">
          <span className="pu-label">{localizedLabel(LOCALE_CHOICE)}</span>
          <PuSeg<Locale>
            label={localizedLabel(LOCALE_CHOICE)}
            value={activeLocale()}
            options={(Object.keys(LOCALES) as Locale[]).map((locale) => ({
              value: locale,
              label: LOCALE_NAMES[locale],
            }))}
            onChange={(next) => {
              if (next === activeLocale()) return;
              rememberLocale(next);
              reload();
            }}
          />
        </div>
        <div className="settings-terminal__locale">
          <span className="pu-label">{t.viewMode}</span>
          <PuSeg<PopViewMode>
            label={t.viewMode}
            value={viewMode}
            options={POP_VIEW_MODES.map((mode) => ({ value: mode, label: t.viewModes[mode] }))}
            onChange={(next) => {
              rememberPopViewMode(next);
              setViewMode(next);
            }}
          />
          <span className="pop-settings__source">{t.viewModeHint}</span>
        </div>
        <div className="pop-settings__stack">
          <PuButton icon="reset" disabled={isLocked} onClick={onReRegister}>
            {messages.workerAssignment.registration.reRegister}
          </PuButton>
        </div>
        {isLocked && (
          <div className="settings-terminal__locked">
            <PuNote tone="warn">{settingsText.lockedHint}</PuNote>
          </div>
        )}
        <PuButton
          variant="danger"
          icon="power"
          className="settings-terminal__exit"
          onClick={() => {
            setExitOpen(true);
          }}
        >
          {settingsText.exit}
        </PuButton>
      </PuSection>
      <ServerSettings
        showLockedHint={false}
        hasKeypad={hasKeypad}
        below={<VersionSection enabled={terminalCode !== null} />}
        above={
          <PuSection
            title={t.warehouseTitle}
            meta={t.current(currentLabel)}
            className="settings-terminal__warehouse"
            grow={false}
          >
            {warehouses.isError ? (
              <PuNote tone="bad">{t.loadFailed}</PuNote>
            ) : warehouses.data === undefined ? (
              <PuNote live>{t.loading}</PuNote>
            ) : options.length === 0 ? (
              <PuNote>{t.empty}</PuNote>
            ) : (
              <div className="settings-terminal__warehouse-row">
                {hasKeypad ? (
                  <PopSelect
                    className="settings-terminal__warehouse-select"
                    aria-label={t.warehouseTitle}
                    disabled={isLocked}
                    value={value}
                    options={warehouseOptions}
                    onChange={(next) => {
                      setPicked(next);
                    }}
                  />
                ) : (
                  <PcSelect
                    label={t.warehouseTitle}
                    value={value}
                    options={warehouseOptions.map((option) => ({
                      value: option.value,
                      text: option.label,
                    }))}
                    isWide
                    isLocked={isLocked}
                    onChange={setPicked}
                  />
                )}
                <PuButton variant="primary" disabled>
                  {t.save}
                </PuButton>
              </div>
            )}
            <PuNote tone="warn">{t.notReady}</PuNote>
          </PuSection>
        }
      />
      {isExitOpen && (
        <PuConfirm
          title={exitText.title}
          confirmLabel={exitText.confirm}
          onCancel={() => {
            setExitOpen(false);
          }}
          onConfirm={() => {
            setExitOpen(false);
            quitPopScreen();
          }}
        >
          {exitText.body}
        </PuConfirm>
      )}
    </div>
  );
};
