
const PROFILE_NAME = /^[A-Za-z0-9_-]{1,20}$/;

export interface LaunchProfile {
  profile?: string;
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

export function profileFolderName(appName: string, profile: string): string {
  return `${appName} (${profile})`;
}
