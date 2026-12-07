import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { PopLabelMediaPanel } from '../../patterns/pop-label-media-panel';
import { chooseTerminalPrinter, useTerminalPrinterName } from '../../patterns/pop-printer-choice';
import {
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuNote,
  PuSection,
  puToast,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { isServerBaselineBuild } from '../../patterns/pop-server-baseline';
import { choosePrinter, storedPrinterName } from '../pop-material-lot-label/printer-choice';
import { useShellSelectsPrinter } from '../pop-material-lot-label/queries';
import { toPrinterView, type PrinterStatus } from '../pop-material-lot-label/types';
import { LOT_PRINTER_STORAGE_KEY, usePrinters } from '../production-result/flow-queries';

const t = messages.popChrome.settingsScreen.printer;
const pickerText = messages.popChrome.printerPicker;

const TONE: Record<PrinterStatus, PuChipTone> = {
  READY: 'ok',
  BUSY: 'warn',
  OFFLINE: 'bad',
  ERROR: 'bad',
};

/* 서버 기준 빌드는 「꺼짐」을 경고로 낮춘다 — 서버 목록 상태가 실제 프린터와 다를 수 있다(`pop-server-baseline`). */
const toneOf = (status: PrinterStatus): PuChipTone =>
  status === 'OFFLINE' && isServerBaselineBuild() ? 'warn' : TONE[status];

/**
 * 설정 › 프린터(사용자 지시 2026-12-04) — 왼쪽 프린터 고르기(머리 줄 「변경」 창을 옮김), 오른쪽 라벨지 설정
 * (톱니 › 라벨지 설정 창을 옮김) · 키패드.
 *
 * ⭐ 고르기는 머리 줄 프린터와 **같은 목록 · 같은 선택**이다 — 줄을 누르면 바로 이 단말에 기억되고
 *    (`pop-printer-choice`) 모든 발행 화면이 따른다. 확인 창을 거치지 않는다(설정 화면이라 되돌리기 쉽다).
 */
export const PrinterTab = () => {
  useTerminalPrinterName();
  const printers = usePrinters('PRODUCTION_LOT_LABEL');
  const isSelectable = useShellSelectsPrinter().data === true;
  const [rememberedPrinter] = useState(() => storedPrinterName(LOT_PRINTER_STORAGE_KEY));
  const views = useMemo(
    () => (printers.data === undefined ? undefined : printers.data.map(toPrinterView)),
    [printers.data],
  );
  const selected = choosePrinter(
    views ?? [],
    null,
    isSelectable ? rememberedPrinter : null,
  ).printer;

  return (
    <PuCols variant="list">
      {/* [다시 찾기]는 제목 줄 오른쪽에 — 목록이 비어도 같은 자리에 선다(#452 · 사용자 지시 2026-12-07). */}
      <PuSection
        title={t.title}
        meta={
          <PuButton
            size="sm"
            icon="reset"
            disabled={printers.isFetching}
            onClick={() => {
              void printers.refetch();
            }}
          >
            {t.refresh}
          </PuButton>
        }
      >
        {printers.isError ? (
          <PuNote tone="bad">{t.loadFailed}</PuNote>
        ) : views === undefined ? (
          <PuNote live>{t.loading}</PuNote>
        ) : views.length === 0 ? (
          <PuEmpty icon="print" title={pickerText.empty} />
        ) : (
          <div className="pu-list" role="listbox" aria-label={t.title}>
            {views.map((printer) => {
              const on = printer.printerName === selected?.printerName;
              return (
                <button
                  key={printer.printerName}
                  type="button"
                  role="option"
                  className={on ? 'pu-opt is-on' : 'pu-opt'}
                  aria-selected={on}
                  onClick={() => {
                    if (on) return;
                    chooseTerminalPrinter(printer.printerName);
                    puToast(t.chosen(printer.displayName));
                  }}
                >
                  <span className="prn-pick__name">{printer.displayName}</span>
                  <span className="tail prn-pick__tail">
                    {printer.isDefault && <PuChip tone="info">{pickerText.defaultMark}</PuChip>}
                    <PuChip tone={toneOf(printer.status)}>
                      {pickerText.status[printer.status]}
                    </PuChip>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </PuSection>
      {/* 프린터마다 읽는 라벨지 값이 다르다 — 고른 프린터가 바뀌면 판을 새로 세운다. */}
      <PopLabelMediaPanel key={selected?.printerName ?? ''} printerName={selected?.printerName} />
    </PuCols>
  );
};
