import { Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  isNonEnglishInput,
  ScanKeyboardWarning,
  SCAN_FIELD_WARN_CLASS,
} from '../../patterns/scan-keyboard-warning';

const t = messages.inspectionDocuments.scan;

export interface LotScanProps {
  inspectionTypeCode: string;
  onFound: (inspectionRequestId: number, scannedLotId: number | null) => void;
  matchBy?: 'lot' | 'workOrder';
  noRequestMessage?: string;
  focusSignal?: number;
  inboundLotPlantIds?: readonly number[];
}

const usePlaceholderWidth = (
  inputRef: RefObject<HTMLInputElement | null>,
  placeholder: string,
): number | null => {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = (): void => {
      const input = inputRef.current;
      const cell = input?.closest('form')?.firstElementChild;
      const context = document.createElement('canvas').getContext('2d');
      if (!input || !cell || context === null) return;
      const style = getComputedStyle(input);
      context.font = style.font;
      const text = context.measureText(placeholder).width;
      const content =
        input.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      const frame = cell.getBoundingClientRect().width - content;
      if (!Number.isFinite(text) || text <= 0 || !Number.isFinite(frame)) return;
      setWidth(Math.ceil(text + frame + 4));
    };
    measure();
    void document.fonts?.ready.then(measure);
  }, [inputRef, placeholder]);
  return width;
};

const SCAN_KEY_GAP_MS = 60;
const SCAN_IDLE_MS = 150;
const SCAN_MIN_CHARS = 6;

const useScanEnd = (onScanEnd: () => void) => {
  const burst = useRef({ chars: 0, lastAt: 0 });
  const timer = useRef<number | null>(null);
  const latest = useRef(onScanEnd);
  latest.current = onScanEnd;

  const cancel = (): void => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    burst.current = { chars: 0, lastAt: 0 };
  };
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const track = (added: number): void => {
    const now = performance.now();
    const isContinued = now - burst.current.lastAt <= SCAN_KEY_GAP_MS;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (added <= 0) {
      burst.current = { chars: 0, lastAt: 0 };
      return;
    }
    burst.current = { chars: (isContinued ? burst.current.chars : 0) + added, lastAt: now };
    if (burst.current.chars < SCAN_MIN_CHARS) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      burst.current = { chars: 0, lastAt: 0 };
      latest.current();
    }, SCAN_IDLE_MS);
  };

  return { track, cancel };
};

const INBOUND_LOT_PREFIX = 'IL-';

const WORK_ORDER_SOURCE = 'WORK_ORDER';

export const LotScan = ({
  inspectionTypeCode,
  onFound,
  matchBy = 'lot',
  noRequestMessage = t.noRequest,
  focusSignal = 0,
  inboundLotPlantIds,
}: LotScanProps) => {
  const inboundMode = inboundLotPlantIds !== undefined;
  const label = inboundMode ? t.inbound.label : t.label;
  const { client } = useApiClient();
  const [value, setValue] = useState('');
  const [failure, setFailure] = useState<{ text: string; lotNo: string } | null>(null);
  const [isFinding, setIsFinding] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const placeholder = inboundMode ? t.inbound.placeholder : t.placeholder;
  const fieldWidth = usePlaceholderWidth(inputRef, placeholder);
  const nonEnglish = isNonEnglishInput(value);
  const keyboardWarningId = useId();
  useEffect(() => {
    if (focusSignal === 0) return;
    setValue('');
    setFailure(null);
    inputRef.current?.focus();
  }, [focusSignal]);

  const latestValue = useRef(value);
  latestValue.current = value;
  const fail = (text: string): void => {
    setFailure({ text, lotNo: latestValue.current.trim() });
  };
  const dismissFailure = (): void => {
    setFailure(null);
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  };

  const findInboundLotId = async (inboundLotNo: string): Promise<number | null> => {
    for (const plantId of inboundLotPlantIds ?? []) {
      const page = await runRequest(() =>
        client.GET('/logistics/inbound-lots', {
          params: { query: { plantId, q: inboundLotNo, page: 1, size: 5 } },
        }),
      );
      const hit = page.items.find((item) => item.inboundLotNo === inboundLotNo);
      if (hit !== undefined) return hit.inboundLotId;
    }
    return null;
  };

  const openInboundLot = async (inboundLotNo: string): Promise<void> => {
    const inboundLotId = await findInboundLotId(inboundLotNo);
    if (inboundLotId === null) {
      fail(t.inbound.notFound);
      return;
    }
    const requests = await runRequest(() =>
      client.GET('/quality/inspection-requests', {
        params: {
          query: { inspectionTypeCode, pendingOnly: true, inboundLotId, page: 1, size: 5 },
        },
      }),
    );
    const found = requests.items[0];
    if (found === undefined) {
      fail(t.inbound.noRequest);
      return;
    }
    setValue('');
    onFound(found.inspectionRequestId, null);
  };

  const finding = useRef(false);
  const findLatest = useRef<() => void>(() => undefined);
  const scanEnd = useScanEnd(() => findLatest.current());
  const find = async (): Promise<void> => {
    scanEnd.cancel();
    const lotNo = latestValue.current.trim();
    if (lotNo === '' || finding.current) return;
    if (isNonEnglishInput(lotNo)) {
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    finding.current = true;
    setFailure(null);
    setIsFinding(true);
    try {
      if (inboundMode && lotNo.toUpperCase().startsWith(INBOUND_LOT_PREFIX)) {
        await openInboundLot(lotNo);
        return;
      }
      const lots = await runRequest(() =>
        client.GET('/trace/lots', { params: { query: { lotNo, size: 5 } } }),
      );
      const lot = lots.items.find((item) => item.lotNo === lotNo);
      if (lot === undefined) {
        fail(t.notFound);
        return;
      }
      if (matchBy === 'workOrder' && lot.sourceTypeCode !== WORK_ORDER_SOURCE) {
        fail(noRequestMessage);
        return;
      }
      const target = matchBy === 'workOrder' ? { workOrderId: lot.sourceId } : { lotId: lot.lotId };
      const requests = await runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: {
            query: { inspectionTypeCode, pendingOnly: true, ...target, page: 1, size: 5 },
          },
        }),
      );
      const found = requests.items[0];
      if (found === undefined) {
        fail(noRequestMessage);
        return;
      }
      setValue('');
      onFound(found.inspectionRequestId, matchBy === 'lot' ? lot.lotId : null);
    } catch {
      fail(t.failed);
    } finally {
      finding.current = false;
      setIsFinding(false);
    }
  };
  findLatest.current = () => void find();

  return (
    <>
      <form
        className="form-actions"
        aria-label={label}
        style={
          fieldWidth === null
            ? undefined
            : ({ '--lot-scan-width': `${String(fieldWidth)}px` } as CSSProperties)
        }
        onSubmit={(event) => {
          event.preventDefault();
          void find();
        }}
      >
        <TextField
          leadingIcon={<Icon name="barcode_scanner" size={18} />}
          ref={inputRef}
          label={label}
          placeholder={placeholder}
          value={value}
          readOnly={isFinding}
          {...(nonEnglish
            ? {
                containerClassName: SCAN_FIELD_WARN_CLASS,
                'aria-invalid': true,
                'aria-describedby': keyboardWarningId,
              }
            : {})}
          onChange={(event) => {
            scanEnd.track(event.target.value.length - value.length);
            setValue(event.target.value);
          }}
        />
        <Button
          type="submit"
          variant="outlined"
          size="md"
          disabled={isFinding || value.trim() === '' || nonEnglish}
        >
          {t.find}
        </Button>
        {nonEnglish && <ScanKeyboardWarning id={keyboardWarningId} />}
      </form>
      {failure !== null && (
        <Dialog
          className="dialog-icon-not-found"
          open
          size="sm"
          showCloseButton={false}
          title={t.resultTitle}
          onClose={dismissFailure}
          footer={<Button onClick={dismissFailure}>{messages.common.confirm}</Button>}
        >
          <p className="dialog-text">{failure.text}</p>
          <p className="dialog-text lot-scan-failed-no">{failure.lotNo}</p>
        </Dialog>
      )}
    </>
  );
};
