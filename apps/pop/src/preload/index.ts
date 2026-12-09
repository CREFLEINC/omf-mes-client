/**
 * 렌더러로 나가는 **유일한 통로**(#441 결정 — `contextBridge` 하나).
 *
 * 여기 적힌 것 말고는 렌더러가 메인 프로세스에 닿을 수 없다. 새 기능이 필요하면
 * 이 파일에 함수를 더하고 메인의 `ipcMain.handle`을 짝으로 추가한다 —
 * `nodeIntegration`을 켜거나 통로를 하나 더 여는 방식으로 풀지 않는다.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { LabelMedia } from '../main/label-media';
import type { LabelSettings, LabelSize, LabelSizeSource } from '../main/label-settings';
import type { ServerTargetState, ServerTestResult } from '../main/server-target';

/** 라벨지 설정 창이 받는 지금 상태(`label-media:read`). */
interface LabelMediaState {
  /** 보낼 프린터 이름 · 「(OS 기본)」 · 없으면 `null`. */
  printer: string | null;
  hasPrinter: boolean;
  /** 지금 쓰는 값. */
  media: LabelMedia;
  sizeSource: LabelSizeSource;
  /** 드라이버가 알려 준 크기(못 물어봤으면 `null`). */
  driver: LabelSize | null;
  saved: LabelSettings | null;
  /** 단말 환경값이 크기를 정했는가. */
  envPinned: boolean;
}

export interface QueuedRequest {
  id: number;
  endpoint: string;
  payload: string;
  createdAt: string;
}

const api = {
  app: {
    /** 앱 종료 — 화면 [종료] 확인 뒤에만 부른다(#295 규칙 17). */
    quit: (): Promise<void> => ipcRenderer.invoke('app:quit'),
  },
  diag: {
    /** 진단 한 줄을 단말 파일(`logs/flow.log`)에 남긴다. 옛 설치본에는 없다. */
    append: (line: string): Promise<void> => ipcRenderer.invoke('diag:append', line),
  },
  deviceToken: {
    get: (): Promise<string | undefined> => ipcRenderer.invoke('device-token:get'),
    set: (value: string): Promise<void> => ipcRenderer.invoke('device-token:set', value),
  },
  cache: {
    get: (key: string): Promise<string | undefined> => ipcRenderer.invoke('cache:get', key),
    put: (key: string, value: string, fetchedAt: string): Promise<void> =>
      ipcRenderer.invoke('cache:put', key, value, fetchedAt),
  },
  outbox: {
    enqueue: (endpoint: string, payload: string, createdAt: string): Promise<void> =>
      ipcRenderer.invoke('outbox:enqueue', endpoint, payload, createdAt),
    peek: (limit?: number): Promise<QueuedRequest[]> => ipcRenderer.invoke('outbox:peek', limit),
    size: (): Promise<number> => ipcRenderer.invoke('outbox:size'),
    /** 전송이 확정된 뒤에만 부른다 — 보내기 전에 지우면 현장 실적이 사라진다. */
    dequeue: (id: number): Promise<void> => ipcRenderer.invoke('outbox:dequeue', id),
  },
  printers: {
    /**
     * 이 단말에 붙어 있는 프린터와, 실제로 인쇄가 나갈 곳.
     *
     * `target` 이 `null` 이면 **OS 기본 프린터**로 나간다 — 어느 것인지는 OS 가 안다.
     */
    list: (): Promise<{
      printers: { name: string; displayName?: string }[];
      target: string | null;
    }> => ipcRenderer.invoke('printers:list'),
    /**
     * 이 셸이 **명령형(RAW) 인쇄를 할 수 있는가.**
     *
     * ⭐ **형식을 고르는 근거다.** 명령형 라벨(`tspl`)은 대기열의 RAW 자리로 보내야 찍히는데,
     *    그 길은 지금 Windows 에만 있다. 없는 곳에서 명령형을 받아 두면 셸이 인쇄 단계에서
     *    「보낼 프린터를 찾을 수 없다」로 멎고, 화면은 라벨을 못 붙여 다음 걸음으로 못 간다
     *    (WIP-CHAIN-01 D6 실측 2026-09-15 · macOS).
     */
    /** `selectable` — 인쇄(`rendition.save`)가 고른 프린터를 받는가. 옛 설치본에는 없다. */
    capabilities: (): Promise<{ raw: boolean; selectable?: boolean }> =>
      ipcRenderer.invoke('printers:capabilities'),
  },
  rendition: {
    /**
     * 서버가 그려 준 출력물을 파일로 저장하고 만들어진 경로를 돌려준다.
     *
     * `format`은 서버에 요청한 것과 같은 값을 넘긴다(`rendition?format=png|pdf`) —
     * 확장자가 그 값을 따라가고, 내용이 그 형식이 아니면 저장하지 않고 던진다.
     *
     * ⛔ 저장 경로를 렌더러가 정하지 않는다 — 메인이 소유한다.
     * ⛔ 셸이 출력물을 다시 그리지 않는다(설계 결정 18).
     */
    save: (
      bytes: Uint8Array,
      label: string,
      now: string,
      format: 'png' | 'pdf' | 'tspl',
      /**
       * 이 작업을 보낼 프린터(`printers.list` 의 `name`). **선택이다** — 싣지 않으면 지금까지와 같다
       * (기동 시 지정값 → OS 기본). 실으면 그 프린터로만 보내고, 없는 이름이면 다른 곳으로 대신 보내지 않는다.
       */
      printerName?: string,
    ): Promise<string> =>
      ipcRenderer.invoke('rendition:save', bytes, label, now, format, printerName),
    /**
     * 인쇄하지 않고 **파일로만** 남긴다 — TSPL 로 찍은 라벨의 그림을 함께 두는 자리다.
     * 경로·형식 검사는 `save` 와 같다.
     */
    keep: (
      bytes: Uint8Array,
      label: string,
      now: string,
      format: 'png' | 'pdf' | 'tspl',
    ): Promise<string> => ipcRenderer.invoke('rendition:keep', bytes, label, now, format),
  },
  /**
   * 라벨지 설정(톱니 설정 → 라벨지 설정). 값은 단말에만 남고 다음 인쇄부터 바로 따른다 — 서버와 무관하다.
   * 모양은 셸 `label-settings` 가 정본이다. `printerName` 은 화면이 고른 프린터(`printers.list` 의 `name`)다.
   */
  /**
   * 서버 주소(설정 탭 › 서버 연결). 모양은 셸 `server-target` 이 정본이다. `save` 는 저장한 뒤 앱을 다시 띄운다 —
   * `null` 이면 설치 파일 주소로 되돌린다.
   */
  serverTarget: {
    read: (): Promise<ServerTargetState> => ipcRenderer.invoke('server-target:read'),
    test: (target: string): Promise<ServerTestResult> =>
      ipcRenderer.invoke('server-target:test', target),
    save: (target: string | null): Promise<void> =>
      ipcRenderer.invoke('server-target:save', target),
  },
  labelMedia: {
    read: (printerName?: string): Promise<LabelMediaState> =>
      ipcRenderer.invoke('label-media:read', printerName),
    /** `null` 이면 저장한 값을 지운다(환경값 · 프린터 설정 · 기본으로). */
    save: (settings: LabelSettings | null, printerName?: string): Promise<LabelMediaState> =>
      ipcRenderer.invoke('label-media:save', settings, printerName),
    calibrate: (printerName?: string): Promise<void> =>
      ipcRenderer.invoke('label-media:calibrate', printerName),
  },
};

export type PopApi = typeof api;

contextBridge.exposeInMainWorld('pop', api);
