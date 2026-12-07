/**
 * 한 PC 에서 POP 을 여러 대처럼 띄우기 — 검증용 실행 옵션.
 *
 * ```
 * "OMF-MES POP.exe" --window
 * "OMF-MES POP.exe" --window --profile=2
 * ```
 *
 * ⭐ **왜 필요한가.** POP 은 단말 토큰 · 전송 대기 DB · 서버 주소 · 라벨지 설정을 모두
 *   `userData`(`%APPDATA%\OMF-MES POP`) 한 곳에 둔다. 그래서 같은 PC 에서 두 번 띄우면 둘 다
 *   같은 토큰을 읽어 서버에는 단말 하나로 보인다. 투입 POP · 실적 POP 처럼 공정이 다른 단말을
 *   노트북 한 대로 검증하려면 저장 자리를 나눠야 한다.
 *
 * - `--profile=<이름>` : 저장 자리를 `%APPDATA%\OMF-MES POP (<이름>)` 으로 바꾼다. 처음 띄우면
 *   새 단말이라 「기기 등록」부터 한다.
 * - `--window` : 키오스크로 잠그지 않고 일반 창으로 띄운다. 키오스크 둘은 서로 맨 앞 자리와
 *   초점을 되찾으려 다퉈 나란히 쓸 수 없다. 개발자도구는 여전히 잠긴다.
 *
 * ⛔ 현장 단말의 바로 가기에는 붙이지 않는다 — `--window` 는 키오스크가 아니다.
 */

/** 이름에 쓸 수 있는 글자. 폴더 이름이 되므로 경로를 벗어나는 글자를 받지 않는다. */
const PROFILE_NAME = /^[A-Za-z0-9_-]{1,20}$/;

export interface LaunchProfile {
  /** 저장 자리 이름. 없으면 원래 자리(`userData`)를 쓴다. */
  profile?: string;
  /** 키오스크 없이 일반 창으로 띄우는가. */
  windowed: boolean;
}

export class InvalidProfileError extends Error {
  constructor(value: string) {
    super(
      `--profile 값 「${value}」을 쓸 수 없습니다. 영문 · 숫자 · - · _ 로 20자 안에서 적어 주세요.`,
    );
    this.name = 'InvalidProfileError';
  }
}

function readProfile(argv: readonly string[]): string | undefined {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (arg.startsWith('--profile=')) return arg.slice('--profile='.length);
    if (arg === '--profile') return argv[index + 1] ?? '';
  }

  return undefined;
}

export function parseLaunchProfile(argv: readonly string[]): LaunchProfile {
  const profile = readProfile(argv);
  const windowed = argv.includes('--window');

  if (profile === undefined) return { windowed };
  if (!PROFILE_NAME.test(profile)) throw new InvalidProfileError(profile);

  return { profile, windowed };
}

/** 저장 자리 폴더 이름 — 원래 자리 옆에 나란히 놓여 어느 것인지 바로 보이게. */
export function profileFolderName(appName: string, profile: string): string {
  return `${appName} (${profile})`;
}
