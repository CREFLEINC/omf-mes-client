/**
 * 라벨지(용지) 설정 — **명령이 아니라 «단말에 걸린 것»이 정한다.**
 *
 * ⭐ **왜 셸이 손대는가.** 결정 18 은 「출력물은 서버가 그린다」이고 그 원칙은 그대로다 —
 * 여기서 바꾸는 것은 **그림이 아니라 용지 설정**이다. 대지 크기·갭 종류는 그 단말에 무엇이
 * 걸려 있느냐의 문제라 서버가 알 수 없고, 어긋나면 프린터가 **라벨을 찾다가 멈춘다**
 * (실기 실측 2026-09-08 — 「인쇄가 나오다가 멈춘다」).
 *
 * ⛔ **글자·좌표·바코드는 건드리지 않는다.** 바꾸는 줄은 대지·갭·기준점·속도·농도뿐이다.
 *
 * ## 왜 「나오다가 멈추는가」
 *
 * TSPL 은 `SIZE` 로 한 장의 크기를, `GAP`/`BLINE` 으로 **장과 장을 가르는 표시**를 받는다.
 * 걸린 라벨지가 그 선언과 다르면 프린터는 다음 장의 경계를 못 찾아 **용지를 계속 밀다가**
 * 오류로 선다. 종이는 나오는데 인쇄는 안 되는 모습이 이것이다.
 *
 * ## 무엇으로 정하는가
 *
 * 환경 변수로 받는다. 앱을 켜기 전에 준다 — 단말마다 다르고, 바꾼다고 앱을 다시 굽지 않는다.
 *
 * | 변수 | 뜻 | 기본 |
 * | --- | --- | --- |
 * | `POP_LABEL_WIDTH_MM` · `POP_LABEL_HEIGHT_MM` | 한 장의 크기 | 100 × 60 |
 * | `POP_LABEL_MEDIA` | `gap`(라벨지) · `bline`(검은 표시) · `continuous`(연속지) | `gap` |
 * | `POP_LABEL_GAP_MM` | 장 사이 간격(또는 검은 표시 높이) | 3 |
 * | `POP_LABEL_OFFSET_MM` | 경계 보정 | 0 |
 * | `POP_LABEL_SPEED` · `POP_LABEL_DENSITY` | 속도 · 농도 | 4 · 8 |
 */

const numberFromEnv = (key: string, fallback: number): number => {
  const raw = process.env[key];

  if (raw === undefined || raw.trim() === '') return fallback;

  const parsed = Number(raw);

  /* ⛔ 못 읽은 값으로 프린터를 설정하지 않는다 — 그 자리가 곧 「멈춤」이 된다. */
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export type MediaKind = 'gap' | 'bline' | 'continuous';

const mediaKind = (): MediaKind => {
  const raw = (process.env.POP_LABEL_MEDIA ?? 'gap').trim().toLowerCase();

  return raw === 'bline' || raw === 'continuous' ? raw : 'gap';
};

export interface LabelMedia {
  widthMm: number;
  heightMm: number;
  kind: MediaKind;
  gapMm: number;
  offsetMm: number;
  speed: number;
  density: number;
  /**
   * 이형지(밑종이) 가로폭(mm). 있으면 `SIZE` 가로로 이것을 보낸다. `null` 이면 라벨 가로(`widthMm`)와 같다.
   *
   * ⭐ 현장 라벨은 80 × 40 이고 이형지는 82.6 이다(양쪽 1.3 mm 씩, 2026-11-24 사용자 확인). 드라이버의
   *    82.6 × 39.9 는 이형지를 포함한 폭이었고, 좌표는 그 값을 `SIZE` 로 보낸 채 실기에서 맞췄다.
   *    `DIRECTION 1`(180° 돌려 찍기)에서는 `SIZE` 가로가 그림이 놓이는 자리를 정한다 — 라벨 폭 80 만 보내면
   *    그림이 옆으로 밀린다. 그래서 라벨 크기와 이형지 폭을 따로 받는다.
   */
  linerWidthMm: number | null;
}

export const readLabelMedia = (): LabelMedia => ({
  widthMm: numberFromEnv('POP_LABEL_WIDTH_MM', 100),
  heightMm: numberFromEnv('POP_LABEL_HEIGHT_MM', 60),
  kind: mediaKind(),
  /* 3 mm — 12-04 LOT 라벨 출력 규격(스펙 라벨지 Gap 3 mm). 라벨지 설정 창 · 보정(`GAPDETECT`)이 먼저다. */
  gapMm: numberFromEnv('POP_LABEL_GAP_MM', 3),
  offsetMm: numberFromEnv('POP_LABEL_OFFSET_MM', 0),
  speed: numberFromEnv('POP_LABEL_SPEED', 4),
  density: numberFromEnv('POP_LABEL_DENSITY', 8),
  linerWidthMm: null,
});

/** 보낼 대지 줄 — 가로는 이형지 폭이 있으면 그것(`linerWidthMm`), 없으면 라벨 가로. */
const sizeLine = (media: LabelMedia): string =>
  `SIZE ${String(media.linerWidthMm ?? media.widthMm)} mm,${String(media.heightMm)} mm`;

/** 장을 가르는 표시. 연속지는 「가를 것이 없다」이므로 0 으로 적는다. */
const separator = (media: LabelMedia): string => {
  if (media.kind === 'bline') return `BLINE ${String(media.gapMm)} mm,${String(media.offsetMm)} mm`;
  if (media.kind === 'continuous') return 'GAP 0 mm,0 mm';

  return `GAP ${String(media.gapMm)} mm,${String(media.offsetMm)} mm`;
};

/**
 * 단말 설정으로 **머리말을 갈아 끼운다.**
 *
 * 서버(또는 진단 견본)가 보낸 명령에서 대지·갭·기준점·속도·농도 줄을 걷어내고, 이 단말의
 * 것으로 다시 얹는다. 나머지 줄(글자·바코드)은 순서 그대로 둔다.
 *
 * ⚠ **`CLS` 앞에 얹는다.** TSPL 은 `CLS` 에서 그리기 버퍼를 비우므로, 설정은 그 «전»에 서야
 *   그 장에 적용된다.
 */
/**
 * 명령을 줄로 가른다 — **`BITMAP` 자료는 적힌 길이만큼 통째로 한 줄에 둔다.**
 *
 * ⛔ 그림째 보내는 라벨(납품 라벨 · 사용자 지시 2026-09-17)은 `BITMAP` 뒤에 바이너리가 붙고,
 *    그 안에 줄바꿈 바이트가 섞인다. 줄바꿈으로만 가르면 자료가 쪼개져 `\r\n` 으로 다시
 *    이어 붙을 때 바이트가 늘어 그림이 밀린다.
 *
 * ⚠ 다른 줄은 `split(/\r?\n/)` 과 같은 결과를 낸다(끝의 줄바꿈 뒤 빈 줄까지).
 */
export const splitLabelCommands = (commands: string): string[] => {
  const lines: string[] = [];
  let cursor = 0;

  for (;;) {
    const bitmap = /^BITMAP\s+\d+\s*,\s*\d+\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*\d+\s*,/iu.exec(
      commands.slice(cursor, cursor + 64),
    );

    if (bitmap !== null) {
      const end = Math.min(
        commands.length,
        cursor + bitmap[0].length + Number(bitmap[1]) * Number(bitmap[2]),
      );
      lines.push(commands.slice(cursor, end));

      if (commands.startsWith('\r\n', end)) cursor = end + 2;
      else if (commands.startsWith('\n', end)) cursor = end + 1;
      else {
        cursor = end;
        if (cursor >= commands.length) return lines;
        continue;
      }

      continue;
    }

    const newline = commands.indexOf('\n', cursor);

    if (newline === -1) {
      lines.push(commands.slice(cursor));
      return lines;
    }

    lines.push(commands.slice(cursor, newline).replace(/\r$/u, ''));
    cursor = newline + 1;
  }
};

export const applyLabelMedia = (commands: string, media: LabelMedia): string => {
  const lines = splitLabelCommands(commands);

  const body = lines.filter((line) => {
    const head = line.trim().toUpperCase();

    return !(
      head.startsWith('SIZE ') ||
      head.startsWith('GAP ') ||
      head.startsWith('BLINE ') ||
      head.startsWith('REFERENCE ') ||
      head.startsWith('SPEED ') ||
      head.startsWith('DENSITY ') ||
      head.startsWith('DIRECTION ')
    );
  });

  const header = [
    sizeLine(media),
    separator(media),
    `SPEED ${String(media.speed)}`,
    `DENSITY ${String(media.density)}`,
    'DIRECTION 1',
    /* 원점을 못 박는다 — 이전 작업이 남긴 기준점이 그대로 살아 첫 장이 밀려 찍힌 적이 있다. */
    'REFERENCE 0,0',
  ];

  /*
   * ⛔ **머리말을 맨 앞에 «한 번만» 붙이지 않는다.** 한 작업에 라벨이 둘 이상이면 명령이
   *    `…CLS…PRINT` 덩이로 이어져 오는데, 앞에서 걷어낸 대지 선언이 둘째 덩이부터 통째로
   *    사라진다 — 첫 장만 제대로 나오고 그 뒤가 어긋난다(리뷰 지적 2026-09-08).
   *
   * `CLS` 가 한 장의 시작이라, **덩이마다** 그 앞에 다시 세운다.
   */
  const starts = body.filter((line) => line.trim().toUpperCase() === 'CLS').length;

  if (starts === 0) return [...header, ...body].join('\r\n');

  const laid = body.flatMap((line) =>
    line.trim().toUpperCase() === 'CLS' ? [...header, line] : [line],
  );

  return laid.join('\r\n');
};

/**
 * 걸린 라벨지를 **프린터가 스스로 재게** 한다(TSPL2 `GAPDETECT`).
 *
 * ⭐ 「나오다가 멈춘다」가 설정이 아니라 **보정이 안 된 것**일 때 이것이 답이다 — 프린터가
 * 라벨 한두 장을 밀어 보며 경계를 재고 그 값을 기억한다. 라벨지를 갈아 끼운 뒤 한 번 돌린다.
 */
export const calibrationCommands = (media: LabelMedia): string =>
  [sizeLine(media), separator(media), 'GAPDETECT', ''].join('\r\n');

/**
 * **Windows 드라이버에 설정된 용지 크기**를 읽는 스크립트.
 *
 * ⭐ **사람이 값을 적어 주지 않아도 되게 한다**(사용자 지시 2026-09-08). 라벨지는 단말마다
 * 다르고 현장에서 갈아 끼운다 — 그때마다 환경 변수를 고치게 하면 결국 아무도 안 고친다.
 * 프린터 설정에 이미 들어 있는 값을 그대로 쓰는 것이 맞다.
 *
 * ⚠ **`.NET` 이 1/100 인치로 준다.** `PaperSize.Width/Height` 의 단위가 그것이라 mm 로 옮긴다
 *   (1/100 in = 0.254 mm).
 *
 * ⛔ **못 읽으면 조용히 0 을 쓰지 않는다** — 부르는 쪽이 «못 읽었다»로 받아 설정값이나
 *    기본값으로 물러선다. 0 짜리 대지를 보내면 프린터가 그 자리에서 선다.
 */
export const buildMediaProbeScript = (deviceName?: string): string =>
  [
    '$ErrorActionPreference = "Stop"',
    'try {',
    '  Add-Type -AssemblyName System.Drawing',
    '  $s = New-Object System.Drawing.Printing.PrinterSettings',
    deviceName === undefined
      ? '  # 이름을 주지 않으면 OS 기본 프린터의 설정을 본다'
      : `  $s.PrinterName = ${JSON.stringify(deviceName)}`,
    '  $p = $s.DefaultPageSettings.PaperSize',
    '  Write-Output ("{0} {1}" -f $p.Width, $p.Height)',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
  ].join('\n');

/**
 * 라벨 명령이 **스스로 적은 크기**(첫 `SIZE <w> mm,<h> mm`). 없거나 읽을 수 없으면 `null`.
 *
 * ⚠ **드라이버 값보다 앞세우지 않는다.** 라벨 좌표는 9월부터 줄곧 «드라이버가 알려 준 크기»를 `SIZE` 로 보낸
 *   채로 실기에서 맞췄다(`lot-label-tspl.ts` 여백 주석). 라벨이 적은 `SIZE` 를 먼저 쓰게 했더니 현장에서
 *   그리는 자리가 전부 틀어졌다(2026-11-24). 드라이버에 묻지 못했을 때만 쓴다.
 */
export const declaredLabelSize = (
  commands: string,
): { widthMm: number; heightMm: number } | null => {
  const matched = /^\s*SIZE\s+(\d+(?:\.\d+)?)\s*mm\s*,\s*(\d+(?:\.\d+)?)\s*mm/imu.exec(commands);

  if (matched === null) return null;

  const widthMm = Number(matched[1]);
  const heightMm = Number(matched[2]);

  return widthMm > 0 && heightMm > 0 ? { widthMm, heightMm } : null;
};

/** 단말 환경값으로 크기를 못 박았는가 — 그러면 라벨이 적은 크기도 드라이버 값도 덮지 않는다. */
export const isLabelSizePinned = (): boolean =>
  process.env.POP_LABEL_WIDTH_MM !== undefined || process.env.POP_LABEL_HEIGHT_MM !== undefined;

/**
 * 드라이버가 알려 준 용지 크기 기억 — 프린터마다 `ttlMs` 동안. 묻는 데 작업마다 1초 남짓 걸렸다(현장 실측 2026-11-23).
 *
 * ⚠ 못 물어본 것(`null`)도 기억한다 — 같은 프린터에 다시 물어도 같은 데서 막혀 시간만 쓴다.
 * ⚠ 인쇄가 실패하면 부르는 쪽이 `forget` 한다 — 현장에서 라벨지 · 프린터 설정을 바꿨을 수 있다.
 */
export const createMediaMemory = (ttlMs: number, now: () => number = Date.now) => {
  const known = new Map<
    string,
    { at: number; size: { widthMm: number; heightMm: number } | null }
  >();

  return {
    recall: (device: string): { widthMm: number; heightMm: number } | null | undefined => {
      const entry = known.get(device);

      return entry !== undefined && now() - entry.at < ttlMs ? entry.size : undefined;
    },
    remember: (device: string, size: { widthMm: number; heightMm: number } | null): void => {
      known.set(device, { at: now(), size });
    },
    forget: (): void => {
      known.clear();
    },
  };
};

/** 1/100 인치를 mm 로. 소수점 한 자리까지 — 프린터가 그 이상 가리지 못한다. */
const toMillimetres = (hundredthsOfInch: number): number =>
  Math.round(hundredthsOfInch * 0.254 * 10) / 10;

/**
 * 스크립트가 뱉은 줄에서 용지 크기를 읽는다. **읽을 수 없으면 `null`** 이다.
 *
 * ⚠ 프린터가 「Letter」 같은 문서 용지로 설정돼 있으면 라벨보다 훨씬 큰 값이 온다 — 그것도
 *   그 단말의 «설정»이므로 그대로 쓴다. 틀렸다면 고칠 자리는 프린터 설정이지 이 코드가 아니다.
 */
export const parseMediaProbe = (output: string): { widthMm: number; heightMm: number } | null => {
  const matched = /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/u.exec(output.trim());

  if (matched === null) return null;

  const widthMm = toMillimetres(Number(matched[1]));
  const heightMm = toMillimetres(Number(matched[2]));

  return widthMm > 0 && heightMm > 0 ? { widthMm, heightMm } : null;
};

/**
 * 드라이버에서 읽은 크기를 설정 위에 얹는다.
 *
 * ⛔ **사람이 준 값이 먼저다.** 환경 변수를 준 것은 「드라이버 설정을 믿지 못하겠다」는 뜻이라
 *    그쪽을 덮지 않는다.
 */
export const withProbedSize = (
  media: LabelMedia,
  probed: { widthMm: number; heightMm: number } | null,
): LabelMedia => {
  if (probed === null) return media;

  const pinned =
    process.env.POP_LABEL_WIDTH_MM !== undefined || process.env.POP_LABEL_HEIGHT_MM !== undefined;

  return pinned ? media : { ...media, ...probed };
};
