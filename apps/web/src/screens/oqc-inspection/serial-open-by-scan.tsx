import { Button, Icon, TextField } from '@crefle/web-ui';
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
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [value, setValue] = useState('');
  const nonEnglish = isNonEnglishInput(value);
  const keyboardWarningId = useId();
  const errorId = useId();
  const [isFinding, setIsFinding] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fitSearchRef = useFitPlaceholderWidth(scanText.placeholder);

  const openUnpicked = async (lotNo: string, noRequest: string): Promise<void> => {
    const found = await lookupUnpicked(lotNo);
    if (found.kind === 'request') {
      setError(null);
      onOpenByLot(found.inspectionRequestId);
    } else setError(found.kind === 'pqcPending' ? t.pqcPending : noRequest);
  };

  const scanLot = async (lotNo: string): Promise<boolean> => {
    const found = await lookupLot(lotNo);
    if (found.kind === 'notFound') {
      setError(t.openByScanNotFound);
      return false;
    }
    if (found.kind === 'failed') {
      setError(t.lookupFailed);
      return true;
    }
    const requests = requestsToOpen(found.scan.pickedRequests);
    if (requests.length === 0) {
      await openUnpicked(found.scan.lotNo, t.noPickedLotRequest(found.scan.lotNo));
      return true;
    }
    setError(null);
    const [only] = requests;
    if (requests.length === 1 && only !== undefined) onOpenByLot(only.inspectionRequestId);
    else setChoices({ note: t.pickLotRequest, requests, open: onOpenByLot });
    return true;
  };

  const scan = async (serialNo: string): Promise<boolean> => {
    setChoices(null);
    const found = await lookup(serialNo);
    if (found.kind === 'notFound') return scanLot(serialNo);
    if (found.kind === 'failed') {
      setError(t.lookupFailed);
      return true;
    }
    const requests = requestsToOpen(found.scan.pickedRequests);
    if (requests.length === 0) {
      await openUnpicked(found.scan.lotNo, t.noPickedRequest(found.scan.serialNo));
      return true;
    }
    setError(null);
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
      else {
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    } catch {
      setError(t.lookupFailed);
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
          {...(nonEnglish
            ? { 'aria-invalid': true, 'aria-describedby': keyboardWarningId }
            : error !== null
              ? { 'aria-invalid': true, 'aria-describedby': errorId }
              : {})}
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
        {error !== null && (
          <p id={errorId} className="field-error" role="alert">
            {error}
          </p>
        )}
      </form>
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
