import { Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState, type FormEvent } from 'react';

import {
  isNonEnglishInput,
  ScanKeyboardWarning,
  SCAN_FIELD_WARN_CLASS,
} from '../../patterns/scan-keyboard-warning';

import { useLotLookup, useSerialLookup, useUnpickedLotLookup } from './queries';
import { requestsToOpen } from './serials';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';

type OqcSerialScan = components['schemas']['OqcSerialScan'];

const t = messages.oqcInspection.serials;
const scanText = messages.inspectionDocuments.scan;

type PickedRequest = OqcSerialScan['pickedRequests'][number];

interface Choices {
  note: string;
  requests: PickedRequest[];
  open: (inspectionRequestId: number) => void;
}

export const SerialOpenByScan = ({
  onOpen,
  onOpenByLot,
  onFound,
}: {
  onOpen: (inspectionRequestId: number, scan: OqcSerialScan) => void;
  onOpenByLot: (inspectionRequestId: number) => void;
  onFound?: (scan: OqcSerialScan) => void;
}) => {
  const lookup = useSerialLookup();
  const lookupLot = useLotLookup();
  const lookupUnpicked = useUnpickedLotLookup();
  const [failure, setFailure] = useState<{ text: string; scannedNo: string } | null>(null);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [value, setValue] = useState('');
  const nonEnglish = isNonEnglishInput(value);
  const keyboardWarningId = useId();
  const [isFinding, setIsFinding] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fitSearchRef = useFitPlaceholderWidth(scanText.placeholder);

  const fail = (text: string): false => {
    setFailure({ text, scannedNo: value.trim() });
    return false;
  };

  const dismissFailure = (): void => {
    setFailure(null);
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  };

  const openUnpicked = async (lotNo: string, noRequest: string): Promise<boolean> => {
    const found = await lookupUnpicked(lotNo);
    if (found.kind === 'pqcPending') return fail(t.pqcPending);
    if (found.kind === 'none') return fail(noRequest);
    onOpenByLot(found.inspectionRequestId);
    return true;
  };

  const scanLot = async (lotNo: string): Promise<boolean> => {
    const found = await lookupLot(lotNo);
    if (found.kind === 'notFound') return fail(t.openByScanNotFound);
    if (found.kind === 'failed') return fail(t.lookupFailed);
    const requests = requestsToOpen(found.scan.pickedRequests);
    if (requests.length === 0) return openUnpicked(found.scan.lotNo, t.noPickedLotRequest);
    const [only] = requests;
    if (requests.length === 1 && only !== undefined) onOpenByLot(only.inspectionRequestId);
    else setChoices({ note: t.pickLotRequest, requests, open: onOpenByLot });
    return true;
  };

  const scan = async (serialNo: string): Promise<boolean> => {
    setChoices(null);
    const found = await lookup(serialNo);
    if (found.kind === 'notFound') return scanLot(serialNo);
    if (found.kind === 'failed') return fail(t.lookupFailed);
    const requests = requestsToOpen(found.scan.pickedRequests);
    if (requests.length === 0) return openUnpicked(found.scan.lotNo, t.noPickedRequest);
    const picked = { ...found.scan, pickedRequests: requests };
    onFound?.(picked);
    const [only] = requests;
    if (requests.length === 1 && only !== undefined) {
      onOpen(only.inspectionRequestId, found.scan);
      return true;
    }
    setChoices({
      note: t.pickRequest,
      requests,
      open: (inspectionRequestId) => onOpen(inspectionRequestId, picked),
    });
    return true;
  };

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const serialNo = value.trim();
    if (serialNo === '' || isFinding) return;
    if (isNonEnglishInput(serialNo)) {
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    setIsFinding(true);
    try {
      if (await scan(serialNo)) setValue('');
    } catch {
      fail(t.lookupFailed);
    } finally {
      setIsFinding(false);
    }
  };

  return (
    <div className="oqc-inspection-scan">
      <form
        className="form-actions"
        aria-label={scanText.label}
        onSubmit={(event) => void submit(event)}
      >
        <TextField
          leadingIcon={<Icon name="barcode_scanner" size={18} />}
          containerClassName={
            nonEnglish ? `${FIT_PLACEHOLDER_CLASS} ${SCAN_FIELD_WARN_CLASS}` : FIT_PLACEHOLDER_CLASS
          }
          {...(nonEnglish ? { 'aria-invalid': true, 'aria-describedby': keyboardWarningId } : {})}
          ref={(element) => {
            inputRef.current = element;
            fitSearchRef(element);
          }}
          label={scanText.label}
          placeholder={scanText.placeholder}
          value={value}
          readOnly={isFinding}
          onChange={(event) => setValue(event.target.value)}
        />
        <Button
          type="submit"
          variant="outlined"
          size="md"
          disabled={isFinding || value.trim() === '' || nonEnglish}
        >
          {scanText.find}
        </Button>
        {nonEnglish && <ScanKeyboardWarning id={keyboardWarningId} />}
      </form>
      {failure !== null && (
        <Dialog
          className="dialog-icon-not-found"
          open
          size="sm"
          showCloseButton={false}
          title={scanText.resultTitle}
          onClose={dismissFailure}
          footer={<Button onClick={dismissFailure}>{messages.common.confirm}</Button>}
        >
          <p className="dialog-text">{failure.text}</p>
          <p className="dialog-text lot-scan-failed-no">{failure.scannedNo}</p>
        </Dialog>
      )}
      {choices !== null && (
        <div className="form-actions">
          <p className="field-note form-actions-secondary">{choices.note}</p>
          {choices.requests.map((request) => (
            <Button
              key={request.inspectionRequestId}
              type="button"
              size="sm"
              variant="outlined"
              onClick={() => {
                setChoices(null);
                choices.open(request.inspectionRequestId);
              }}
            >
              {request.statusCode === 'COMPLETED'
                ? t.completedRequest(request.inspectionRequestNo)
                : request.inspectionRequestNo}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
};
