import {
  isInLabelMediaRange,
  type LabelMediaShell,
  type LabelMediaState,
  type LabelSettings,
  type LabelSize,
} from '../patterns/pop-label-media';

/**
 * 개발용 가상 라벨지 통로 — `VITE_POP_VIRTUAL_PRINTERS=1` 로 띄운 브라우저 POP 의 가상 프린터(`pop-main.tsx`
 * `virtualPrinterShell()`)에 붙는다(omf-all-around#430).
 *
 * ⭐ **설치본 셸과 같은 모양이다**(`apps/pop/src/preload/index.ts` `labelMedia` · 값과 무엇이 이기는가는
 *    `apps/pop/src/main/label-settings.ts`). 이 통로가 없으면 설정 › 프린터 › 라벨지 설정이 「프린터 설정을 읽지
 *    못했습니다.」만 보여, 브라우저 실증 · 매뉴얼 촬영에서 용지 고르기 · 저장 · 보정 · 견본을 볼 수 없었다.
 * ⭐ 값은 브라우저 저장소에 프린터마다 둔다 — 새로 고쳐도 남는다(`devDeviceToken` 과 같은 방식).
 * ⚠ 꺼진 프린터(`offName`)는 읽기 · 저장 · 보정을 모두 실패로 돌려준다 — 설치본에서 프린터가 응답하지 않을
 *   때와 같게 화면이 「읽지 못했습니다」로 선다.
 *
 * ⛔ 설치본에는 없다(`window.pop` 을 셸이 심으면 `virtualPrinterShell()` 을 지나지 않는다).
 */

/** 셸 기본값(`apps/pop/src/main/label-media.ts` `readLabelMedia` — 환경값이 없을 때)과 같다. */
const BASE = {
  widthMm: 100,
  heightMm: 60,
  kind: 'gap',
  gapMm: 2,
  offsetMm: 0,
  speed: 4,
  density: 8,
  linerWidthMm: null,
} as const;

export const VIRTUAL_LABEL_MEDIA_KEY = 'omf.pop.dev.labelMedia';

export interface VirtualLabelMediaOptions {
  /** 출력되는 가상 프린터(`printers.list` 의 `name`) — 프린터 이름을 싣지 않으면 이것이다. */
  okName: string;
  /** 꺼진 가상 프린터. */
  offName: string;
  /** 가상 프린터 드라이버가 알려 주는 크기 — 「프린터 설정 따르기」 옆에 보인다. */
  driver: LabelSize | null;
  /** 값을 둘 곳. 막힌 브라우저면 던진다 — 그때는 이번 실행에서만 기억한다. */
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

/** 셸 `parseLabelSettings` 와 같은 검사 — 하나라도 틀리면 `null`. */
const parseSettings = (value: unknown): LabelSettings | null => {
  if (typeof value !== 'object' || value === null) return null;

  const raw = value as Partial<Record<keyof LabelSettings, unknown>>;
  const num = (field: Parameters<typeof isInLabelMediaRange>[0], v: unknown): v is number =>
    typeof v === 'number' && isInLabelMediaRange(field, v);

  let size: LabelSize | null = null;
  if (raw.size !== null) {
    const s = raw.size as Partial<Record<keyof LabelSize, unknown>> | undefined;
    if (typeof s !== 'object' || !num('widthMm', s.widthMm) || !num('heightMm', s.heightMm)) {
      return null;
    }
    size = { widthMm: s.widthMm, heightMm: s.heightMm };
  }

  if (raw.kind !== 'gap' && raw.kind !== 'bline' && raw.kind !== 'continuous') return null;
  if (
    !num('gapMm', raw.gapMm) ||
    !num('offsetMm', raw.offsetMm) ||
    !num('speed', raw.speed) ||
    !num('density', raw.density)
  ) {
    return null;
  }

  let liner: number | null = null;
  if (size !== null && raw.linerWidthMm !== null && raw.linerWidthMm !== undefined) {
    if (!num('linerWidthMm', raw.linerWidthMm) || raw.linerWidthMm < size.widthMm) return null;
    liner = raw.linerWidthMm;
  }

  return {
    size,
    kind: raw.kind,
    gapMm: raw.gapMm,
    offsetMm: raw.offsetMm,
    speed: raw.speed,
    density: raw.density,
    linerWidthMm: liner,
  };
};

export const createVirtualLabelMedia = ({
  okName,
  offName,
  driver,
  storage,
}: VirtualLabelMediaOptions): LabelMediaShell => {
  /* 저장소가 막힌 브라우저 — 이번 실행에서만 쓴다. */
  const memory = new Map<string, LabelSettings | null>();
  const keyOf = (printer: string): string => `${VIRTUAL_LABEL_MEDIA_KEY}.${printer}`;

  /** 보낼 프린터 — 꺼졌거나 없는 이름이면 셸처럼 던진다. */
  const reachable = (printerName?: string): string => {
    const to = printerName ?? okName;
    if (to === offName) throw new Error('가상 프린터 2가 꺼져 있어 응답하지 않습니다.');
    if (to !== okName) throw new Error(`가상 프린터 「${to}」를 찾을 수 없습니다.`);
    return to;
  };

  const readSaved = (printer: string): LabelSettings | null => {
    try {
      const raw = storage().getItem(keyOf(printer));
      return raw === null ? null : parseSettings(JSON.parse(raw));
    } catch {
      return memory.get(printer) ?? null;
    }
  };

  const writeSaved = (printer: string, settings: LabelSettings | null): void => {
    memory.set(printer, settings);
    try {
      if (settings === null) storage().removeItem(keyOf(printer));
      else storage().setItem(keyOf(printer), JSON.stringify(settings));
    } catch {
      /* 저장소가 막혔다 — 위 메모리 값으로 이번 실행에서만 따른다. */
    }
  };

  /* 셸 `resolveLabelMedia` 와 같은 차례: 화면에서 정한 크기 → 드라이버 → 기본(환경값 · 라벨 선언은 없다). */
  const stateOf = (printer: string): LabelMediaState => {
    const saved = readSaved(printer);
    const rest =
      saved === null
        ? BASE
        : {
            ...BASE,
            kind: saved.kind,
            gapMm: saved.gapMm,
            offsetMm: saved.offsetMm,
            speed: saved.speed,
            density: saved.density,
          };

    if (saved?.size != null) {
      return {
        printer,
        hasPrinter: true,
        media: { ...rest, ...saved.size, linerWidthMm: saved.linerWidthMm },
        sizeSource: 'saved',
        driver,
        saved,
        envPinned: false,
      };
    }

    return {
      printer,
      hasPrinter: true,
      media: driver === null ? rest : { ...rest, ...driver },
      sizeSource: driver === null ? 'default' : 'driver',
      driver,
      saved,
      envPinned: false,
    };
  };

  return {
    read: async (printerName) => stateOf(reachable(printerName)),
    save: async (settings, printerName) => {
      const printer = reachable(printerName);
      const parsed = settings === null ? null : parseSettings(settings);
      /* 셸처럼 경계에서 한 번 더 본다. */
      if (settings !== null && parsed === null) {
        throw new Error('라벨지 설정 값이 범위를 벗어났습니다.');
      }
      writeSaved(printer, parsed);
      return stateOf(printer);
    },
    /* 보정은 종이를 밀어 재는 일이라 가상 프린터에서는 «성공»만 돌려준다. */
    calibrate: async (printerName) => {
      reachable(printerName);
    },
  };
};
