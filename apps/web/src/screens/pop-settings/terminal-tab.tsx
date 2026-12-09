import { LOCALES, activeLocale, messages, named, type Locale } from '@omf-mes/i18n';
import { useState } from 'react';

import { quitPopScreen } from '../../patterns/pop-screen-nav';

import { LOCALE_CHOICE, LOCALE_NAMES, rememberLocale } from '../../patterns/locale-preference';
import { localizedLabel } from '../../patterns/localized-label';
import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopRegistration } from '../../patterns/pop-registration';
import { PopSelect } from '../../patterns/pop-select';
import { usePopWarehouses, type PopWarehouse } from '../../patterns/pop-terminal-warehouse';
import { PuButton, PuConfirm, PuKv, PuNote, PuSection, PuSeg } from '../../patterns/pop-uniform';
import { ServerSettings } from './server-settings';
import { localName } from '../../patterns/master-name';

const t = messages.popChrome.settingsScreen.terminal;
const settingsText = messages.popChrome.settingsScreen;
const exitText = messages.popChrome.exit;

/** 선택 칸 값 — 창고 번호, 또는 「지정 안 함」. */
const NONE = 'none';

const labelOf = (warehouse: PopWarehouse): string =>
  named(warehouse.warehouseName, warehouse.warehouseCode);

/**
 * 고를 수 있는 창고 — 사내 창고만(사용자 결정 2026-12-04 · 외부 창고 표시 `isExternal` 로 거른다). 지금 소속 창고는
 * 외부 창고여도 남긴다 — 무엇이 골라져 있는지 보여야 한다.
 */
export const selectableWarehouses = (
  warehouses: readonly PopWarehouse[],
  currentId: number | null,
): PopWarehouse[] =>
  warehouses
    .filter((warehouse) => !warehouse.isExternal || warehouse.warehouseId === currentId)
    .sort((left, right) => left.warehouseCode.localeCompare(right.warehouseCode));

/**
 * 설정 › 단말(사용자 지시 2026-12-04) — 단말 · 서버 연결 · 프로그램 종료를 한 탭에 모았다.
 * 왼쪽 단말 정보 · [단말 재등록] · [프로그램 종료], 가운데 위 소속 창고(선택 칸) · 아래 서버 연결, 오른쪽 숫자 키패드(서버 IP).
 *
 * ⭐ 창고는 사번을 넣기 전에만 바꾼다(사용자 결정 2026-12-04) — 작업자가 실수로 바꾸면 이 단말의 재고 조회 ·
 *    적재 위치 라벨 · 자재 반납 · 출하 완료가 엉뚱한 창고로 열린다. [단말 재등록]도 같은 규칙이다(#334).
 * ⚠ 서버가 단말 토큰으로 자기 창고를 바꾸는 길을 아직 열지 않았다 — 그때까지 [저장]은 꺼 두고 관리웹 단말 관리를
 *   안내한다.
 */
export const TerminalTab = () => {
  const { terminal, restart } = usePopRegistration();

  return (
    <TerminalSettings
      terminalCode={terminal?.terminalCode ?? null}
      terminalTypeCode={terminal?.terminalTypeCode ?? null}
      onReRegister={restart}
    />
  );
};

const reloadPage = (): void => {
  globalThis.location.reload();
};

/** 단말 탭 본문 — 등록 겹(`usePopRegistration`) 밖에서도 그려 볼 수 있게 값을 받는다. */
export const TerminalSettings = ({
  terminalCode,
  terminalTypeCode,
  onReRegister,
  reload = reloadPage,
}: {
  terminalCode: string | null;
  terminalTypeCode: string | null;
  onReRegister: () => void;
  /** 언어를 고른 뒤 화면을 다시 세우는 일. 시험에서만 갈아 끼운다(jsdom 은 새로고침을 구현하지 않는다). */
  reload?: () => void;
}) => {
  const { terminalId, processes, equipment, workerNo, warehouseId = null } = usePopIdentity();
  const warehouses = usePopWarehouses(terminalId !== null);
  const [picked, setPicked] = useState<string | null>(null);
  const [isExitOpen, setExitOpen] = useState(false);
  const isLocked = workerNo !== null;
  const current = warehouseId === null ? NONE : String(warehouseId);
  const value = picked ?? current;
  const options = selectableWarehouses(warehouses.data ?? [], warehouseId);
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
        {/*
         * 표시 언어(사용자 결정 2026-12-09) — 전에는 Windows 표시 언어만 따랐다. 고르면 이 단말이 기억하고 화면을 다시
         * 연다(문구를 모듈이 실릴 때 붙잡으므로 그 자리에서 바꿀 수 없다 — `patterns/locale-preference`).
         * 사번이 있어도 바꿀 수 있다 — 작업자마다 읽는 언어가 다르다. 언어 이름은 각자 제 언어로 적는다.
         */}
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
        {/* [프로그램 종료] — 단말 탭 왼쪽 아래(사용자 지시 2026-12-04). 확인 창을 거친다(#295 시안 규칙 17). */}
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
              /*
               * 선택 칸 하나 + [저장](사용자 지시 2026-12-04 — 타일 열여섯 개가 세로를 다 차지해 서버 연결이 밀렸다).
               * 누르면 POP 선택 창(쪽 넘김 · 검색)이 뜬다.
               */
              <div className="settings-terminal__warehouse-row">
                <PopSelect
                  className="settings-terminal__warehouse-select"
                  aria-label={t.warehouseTitle}
                  disabled={isLocked}
                  value={value}
                  options={[
                    { value: NONE, label: t.unset },
                    ...options.map((warehouse) => ({
                      value: String(warehouse.warehouseId),
                      label: labelOf(warehouse),
                    })),
                  ]}
                  onChange={(next) => {
                    setPicked(next);
                  }}
                />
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
