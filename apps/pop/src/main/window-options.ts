
export interface WindowOptionsInput {
  preloadPath: string;
  isDev?: boolean;
  windowed?: boolean;
  workArea?: { width: number; height: number };
}

export interface WebPreferences {
  preload: string;
  contextIsolation: true;
  nodeIntegration: false;
  sandbox: true;
  webSecurity: true;
  devTools: boolean;
}

export interface KioskWindowOptions {
  kiosk: boolean;
  frame: boolean;
  fullscreen: boolean;
  autoHideMenuBar: boolean;
  width: number;
  height: number;
  resizable: boolean;
  webPreferences: WebPreferences;
}

export const PANEL_WIDTH = 1920;
export const PANEL_HEIGHT = 1080;

export function createKioskWindowOptions({
  preloadPath,
  isDev = false,
  windowed = false,
  workArea,
}: WindowOptionsInput): KioskWindowOptions {
  const asWindow = isDev || windowed;
  const fit = (panel: number, available: number | undefined): number =>
    asWindow && available !== undefined && available > 0 ? Math.min(panel, available) : panel;

  return {
    kiosk: !asWindow,
    frame: asWindow,
    fullscreen: !asWindow,
    autoHideMenuBar: !asWindow,
    width: fit(PANEL_WIDTH, workArea?.width),
    height: fit(PANEL_HEIGHT, workArea?.height),
    resizable: asWindow,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: isDev,
    },
  };
}
