
export type RenditionFormat = 'png' | 'pdf' | 'tspl';

export type PrintTarget =
  | { kind: 'file'; filePath: string }
  | { kind: 'printer'; deviceName?: string };

export interface Rendition {
  bytes: Uint8Array;
  format: RenditionFormat;
  label: string;
}

export interface FileWriter {
  write(filePath: string, bytes: Uint8Array): Promise<void>;
}

export interface SilentPrinter {
  print(deviceName: string | undefined, rendition: Rendition): Promise<void>;
}

export class EmptyRenditionError extends Error {
  constructor(label: string) {
    super(`출력물이 비어 있다: ${label}`);
    this.name = 'EmptyRenditionError';
  }
}

export class PrinterUnavailableError extends Error {
  constructor(available: readonly string[] = []) {
    super(
      available.length === 0
        ? '인쇄할 프린터를 찾을 수 없다 — 이 단말에 등록된 프린터가 없다. 출력물은 파일로 남았다'
        : `인쇄할 프린터를 찾을 수 없다 — 기본 프린터가 지정돼 있지 않다(등록된 프린터: ${available.join(', ')}). 출력물은 파일로 남았다`,
    );
    this.name = 'PrinterUnavailableError';
  }
}

export class UnknownFormatError extends Error {
  constructor(value: unknown) {
    super(`아는 출력물 형식이 아니다: ${String(value)}`);
    this.name = 'UnknownFormatError';
  }
}

export class FormatMismatchError extends Error {
  constructor(format: RenditionFormat) {
    super(`받은 내용이 ${format}가 아니다 — 이름과 내용이 어긋난 파일을 남기지 않는다`);
    this.name = 'FormatMismatchError';
  }
}

const SIGNATURES: Record<RenditionFormat, number[]> = {
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d],
  tspl: [0x53, 0x49, 0x5a, 0x45, 0x20],
};

export function matchesFormat(bytes: Uint8Array, format: RenditionFormat): boolean {
  return SIGNATURES[format].every((byte, index) => bytes[index] === byte);
}

export function isRenditionFormat(value: unknown): value is RenditionFormat {
  return value === 'png' || value === 'pdf' || value === 'tspl';
}

export class RenditionPrinter {
  constructor(
    private readonly files: FileWriter,
    private readonly printer?: SilentPrinter,
  ) {}

  async print(rendition: Rendition, target: PrintTarget): Promise<void> {
    if (rendition.bytes.length === 0) throw new EmptyRenditionError(rendition.label);
    if (!matchesFormat(rendition.bytes, rendition.format)) {
      throw new FormatMismatchError(rendition.format);
    }

    if (target.kind === 'file') {
      await this.files.write(target.filePath, rendition.bytes);
      return;
    }

    if (this.printer === undefined) throw new PrinterUnavailableError();
    await this.printer.print(target.deviceName, rendition);
  }
}

export function toRenditionFileName(label: string, now: string, format: RenditionFormat): string {
  return `${sanitize(label)}_${sanitize(now)}.${format}`;
}

function sanitize(value: string): string {
  return value.replace(/[^\p{L}\p{N}._-]/gu, '_').replace(/\.+/g, '-');
}
