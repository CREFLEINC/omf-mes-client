import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { useTerminalPrinterName } from '../../../patterns/pop-printer-choice';
import { popSettingsPath } from '../../../patterns/pop-screen-catalog';
import { PuIcon } from '../../../patterns/pop-uniform';
import { chipStatusOf } from '../../pop-material-lot-label/printer-chip';
import { choosePrinter, storedPrinterName } from '../../pop-material-lot-label/printer-choice';
import { useShellSelectsPrinter } from '../../pop-material-lot-label/queries';
import { toPrinterView } from '../../pop-material-lot-label/types';
import { LOT_PRINTER_STORAGE_KEY, usePrinters } from '../../production-result/flow-queries';

const t = messages.popChrome.header;

/**
 * 맨 위 줄의 프린터(omf-all-around#288) — 생산 작업 머리줄과 **같은 프린터**다.
 *
 * ⭐ 아이콘과 상태 점만 보인다(사용자 지시 2026-12-04). 이름은 접근 이름이 읽어 주고, 누르면 설정 › 프린터로
 *    간다 — 프린터 고르기와 라벨지 설정이 그곳에 있다. 고른 프린터는 이 단말에 기억되고(`pop-printer-choice`)
 *    모든 발행 화면이 따른다.
 * ⛔ 「없다」와 「모른다」를 같은 점으로 그리지 않는다(G-9) — 조회 중 · 실패는 회색 점이다.
 */
export const HeaderPrinter = () => {
  const navigate = useNavigate();
  /* 고른 프린터가 바뀌면 다시 그린다 — 고르는 값은 `choosePrinter` 가 읽는다. */
  useTerminalPrinterName();
  const printers = usePrinters('PRODUCTION_LOT_LABEL');
  const isSelectable = useShellSelectsPrinter().data === true;
  /* 생산 작업과 같이 화면을 열 때 한 번만 읽는다. */
  const [rememberedPrinter] = useState(() => storedPrinterName(LOT_PRINTER_STORAGE_KEY));
  const views = useMemo(
    () => (printers.data === undefined ? undefined : printers.data.map(toPrinterView)),
    [printers.data],
  );
  const choice = choosePrinter(views ?? [], null, isSelectable ? rememberedPrinter : null);
  const selected = choice.printer;
  const status =
    views === undefined || printers.isError
      ? 'unknown'
      : selected === null
        ? 'warning'
        : chipStatusOf(selected.status);

  return (
    <Button
      className="pop-logout pop-nav-top__icon-button pop-nav-top__printer-button"
      variant="outlined"
      size="md"
      aria-label={t.printerLabel(selected?.displayName ?? null)}
      onClick={() => {
        void navigate(popSettingsPath('printer'));
      }}
    >
      <PuIcon name="print" className="pop-nav-icon" />
      <span className="prn-chip__dot" data-status={status} aria-hidden="true">
        ●
      </span>
    </Button>
  );
};
