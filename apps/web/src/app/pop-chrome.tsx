import { useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';

import { usePopIdentity } from '../patterns/pop-identity';
import { useLegacyOutboxDrain } from '../patterns/pop-legacy-outbox';
import { setPrinterTerminal } from '../patterns/pop-printer-choice';
import {
  usePopRegistration,
  useRefreshPopTerminalOnScreenEntry,
} from '../patterns/pop-registration';
import { POP_SETTINGS_PATH } from '../patterns/pop-screen-catalog';
import { PopScreenNav } from '../patterns/pop-screen-nav';
import { PopShiftWorkerCheck } from '../patterns/pop-shift-worker-check';
import { PopUpdateButton } from '../patterns/pop-update';
import { PopTopPrinterTarget, PopTopStatusTarget } from '../patterns/pop-top-status';
import { PuToastHost } from '../patterns/pop-uniform';
import { usePopViewMode } from '../patterns/pop-view-mode';
import { usePopWorkWarehouseId } from '../patterns/pop-work-warehouse';
import { setWorkerSession } from '../patterns/worker-session';
import { HeaderPrinter } from '../screens/pop-home/login/header-printer';
import { PopLoginDialog } from '../screens/pop-home/login/login-panel';

export const POP_ENTRY_PATH = '/pop/home';

export const PopChrome = () => {
  useRefreshPopTerminalOnScreenEntry();
  const { terminal } = usePopRegistration();
  setPrinterTerminal(terminal?.terminalCode ?? null);
  const { workerNo, warehouseId } = usePopIdentity();
  const workWarehouseId = usePopWorkWarehouseId();
  const isPc = usePopViewMode(warehouseId) === 'pc';
  useLegacyOutboxDrain(terminal !== null);
  const { pathname } = useLocation();
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  const [printerSlot, setPrinterSlot] = useState<HTMLElement | null>(null);
  const [loginChoice, setLoginOpen] = useState<boolean | null>(null);
  const isLoginOpen = loginChoice ?? (isPc && pathname === POP_ENTRY_PATH);

  if (workerNo === null && pathname !== POP_ENTRY_PATH && pathname !== POP_SETTINGS_PATH) {
    return <Navigate to={POP_ENTRY_PATH} replace />;
  }

  return (
    <div className="pop-frame">
      <PopScreenNav
        terminalCode={terminal?.terminalCode ?? null}
        printer={<HeaderPrinter />}
        update={<PopUpdateButton enabled={terminal !== null} />}
        statusRef={setStatusSlot}
        printerRef={setPrinterSlot}
        onLogin={() => {
          setLoginOpen(true);
        }}
      />
      {isLoginOpen && workerNo === null && (
        <PopLoginDialog
          onClose={() => {
            setLoginOpen(false);
          }}
        />
      )}
      <PopShiftWorkerCheck
        onChangeWorker={() => {
          setWorkerSession(null);
          setLoginOpen(true);
        }}
      />
      <div className="pop-frame__body">
        <PopTopStatusTarget.Provider value={statusSlot}>
          <PopTopPrinterTarget.Provider value={printerSlot}>
            <Outlet key={String(workWarehouseId)} />
          </PopTopPrinterTarget.Provider>
        </PopTopStatusTarget.Provider>
      </div>
      <PuToastHost />
    </div>
  );
};
