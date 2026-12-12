
import {
  type LotLabelFields,
  SAMPLE_LOT,
  SAMPLE_SHIPPING,
  type ShippingLabelFields,
  buildLotLabel,
  buildShippingLabel,
} from './tspl-label';

export type LabelKind = 'lot' | 'shipping';

export type LabelSource =
  | { kind: 'list' }
  | { kind: 'sample'; label: LabelKind }
  | { kind: 'file'; path: string };

export interface LabelCommand {
  source: LabelSource;
  printerName?: string;
}

export class LabelCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LabelCommandError';
  }
}

const KINDS: readonly LabelKind[] = ['lot', 'shipping'];

const isKind = (value: string | undefined): value is LabelKind =>
  KINDS.includes(value as LabelKind);

export function parseLabelCommand(argv: readonly string[]): LabelCommand | undefined {
  const at = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    const next = index === -1 ? undefined : argv[index + 1];

    return next?.startsWith('--') === true ? undefined : next;
  };

  const source = ((): LabelSource | undefined => {
    if (argv.includes('--list-printers')) return { kind: 'list' };

    if (argv.includes('--print-sample')) {
      const label = at('--print-sample');

      if (!isKind(label)) {
        throw new LabelCommandError(
          `--print-sample 은 ${KINDS.join(' 또는 ')} 다: ${String(label)}`,
        );
      }

      return { kind: 'sample', label };
    }

    if (argv.includes('--print-label')) {
      const path = at('--print-label');

      if (path === undefined) throw new LabelCommandError('--print-label 에 값 파일 경로가 없다');

      return { kind: 'file', path };
    }

    return undefined;
  })();

  if (source === undefined) return undefined;

  const printerName = at('--printer')?.trim();

  return { source, printerName: printerName === '' ? undefined : printerName };
}

export function parseHandWrittenJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    throw new LabelCommandError('JSON 형식이 아니다 — 쉼표·따옴표를 확인해라');
  }
}

export function buildLabelFromFields(source: unknown): string {
  if (typeof source !== 'object' || source === null) {
    throw new LabelCommandError('값 파일이 객체가 아니다');
  }

  const value = source as Record<string, unknown>;
  const label = value.label;

  if (!isKind(typeof label === 'string' ? label : undefined)) {
    throw new LabelCommandError(`label 은 ${KINDS.join(' 또는 ')} 다: ${String(label)}`);
  }

  const missing: string[] = [];
  const need = (name: string): string => {
    const raw = value[name];
    const text = typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : '';

    if (text === '') missing.push(name);

    return text;
  };

  const optional = (name: string): string | undefined => {
    const raw = value[name];

    return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined;
  };

  const built = label === 'lot' ? lotFrom(need, optional('extra')) : shippingFrom(need);

  if (missing.length > 0) {
    throw new LabelCommandError(`값이 빠졌다: ${missing.join(', ')}`);
  }

  return built;
}

function lotFrom(need: (name: string) => string, extra: string | undefined): string {
  const fields: LotLabelFields = {
    type: need('type'),
    status: need('status'),
    partNo: need('partNo'),
    partName: need('partName'),
    lotNo: need('lotNo'),
    qty: need('qty'),
    uom: need('uom'),
    dateCaption: need('dateCaption'),
    dateTime: need('dateTime'),
    extra,
  };

  return buildLotLabel(fields);
}

function shippingFrom(need: (name: string) => string): string {
  const fields: ShippingLabelFields = {
    type: need('type'),
    status: need('status'),
    shipTo: need('shipTo'),
    customerPartNo: need('customerPartNo'),
    partNo: need('partNo'),
    partName: need('partName'),
    lotNo: need('lotNo'),
    qty: need('qty'),
    uom: need('uom'),
    boxNo: need('boxNo'),
    shipmentNo: need('shipmentNo'),
    shipDateTime: need('shipDateTime'),
  };

  return buildShippingLabel(fields);
}

export const sampleLabel = (label: LabelKind): string =>
  label === 'lot' ? buildLotLabel(SAMPLE_LOT) : buildShippingLabel(SAMPLE_SHIPPING);
