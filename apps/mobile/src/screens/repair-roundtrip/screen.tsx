import { AlertBanner, Chip, Table, TextField, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useAdvanceTo } from '../../patterns/advance-to';
import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useBackStep } from '../../patterns/back-step';
import { playErrorTone } from '../../patterns/error-tone';
import { useHeldRequest } from '../../patterns/idempotency';
import { useScannedLot } from '../../patterns/lots';
import {
  type DefectCodeLabel,
  uomLabelOf,
  useDefectCodes,
  useItem,
  useUomCodes,
} from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { toApiError } from '../../patterns/request';
import { ScanReplaceDialog } from '../../patterns/scan-replace-dialog';
import { ScanZone } from '../../patterns/scan-zone';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure, useSaveRefusal } from '../../patterns/load-failure';
import {
  useDefectRecords,
  useDispatchRepair,
  useOpenRepairs,
  useOpenRepairsForLot,
  useReturnRepair,
} from './queries';
import {
  DEFECT_WINDOW_DAYS,
  FAILED,
  SUCCEEDED,
  canDispatch,
  canReturn,
  isAlreadyOpen,
  openFor,
  qtyProblem,
  toDispatchBody,
  toReturnBody,
  type DefectRecord,
  type RepairExecution,
  type RepairResult,
} from './repair';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.repairRoundtrip;
const required = messages.common.required;

const stamp = (iso: string): string => {
  const at = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
};

const codeLabel = (
  codes: UseQueryResult<Map<number, DefectCodeLabel>>,
  record: DefectRecord,
): string => {
  if (codes.data === undefined) {
    return codes.isError ? t.defect.unknownCode : '';
  }

  const found = codes.data.get(record.defectCodeId);

  return found === undefined
    ? t.defect.unknownCode
    : t.defect.code(found.defectCode, found.defectName);
};

export const RepairRoundtripScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();
  const saveRefusal = useSaveRefusal();

  const online = useOnlineStatus();
  const { worker } = useWorkerSession();

  const [dispatchingMore, setDispatchingMore] = useState(false);
  const [scanned, setScanned] = useState<string | null>(null);
  const [defectId, setDefectId] = useState<number | null>(null);
  const [executionId, setExecutionId] = useState<number | null>(null);
  const [qty, setQty] = useState('');
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [result, setResult] = useState<RepairResult | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [scanSeq, setScanSeq] = useState(0);
  const qtySection = useRef<HTMLDivElement | null>(null);
  const resultSection = useRef<HTMLDivElement | null>(null);
  const attempt = useHeldRequest();

  const scanField = useScanField({
    applied: done === null ? scanned : null,
    onScan: (value) => {
      setScanned(value);
      setScanSeq((seq) => seq + 1);
      setDefectId(null);
      setExecutionId(null);
      setQty('');
      setResult(null);
      setDispatchingMore(false);
      setDone(null);
    },
  });

  const lot = useScannedLot(scanned);
  const lotId = lot.data?.lotId ?? null;
  const item = useItem(lot.data?.itemId ?? null);
  const uoms = useUomCodes(true);
  const defectCodes = useDefectCodes(true);
  const defects = useDefectRecords(lotId);
  const scopedOpen = useOpenRepairsForLot(lotId);
  const allOpen = useOpenRepairs();
  const dispatch = useDispatchRepair();
  const returning = useReturnRepair();

  useEffect(() => {
    if (defects.data?.length === 1) {
      setDefectId(defects.data[0]?.defectRecordId ?? null);
    }
  }, [defects.data]);

  useEffect(() => {
    if (scopedOpen.data?.length === 1) {
      setExecutionId(scopedOpen.data[0]?.repairExecutionId ?? null);
    }
  }, [scopedOpen.data]);

  const defect = defects.data?.find((each) => each.defectRecordId === defectId) ?? null;
  const execution = scopedOpen.data?.find((each) => each.repairExecutionId === executionId) ?? null;
  const alreadyOpen =
    defect === null ? null : openFor(scopedOpen.data ?? [], defect.defectRecordId);
  const openRepairs = scopedOpen.data ?? [];
  const dispatchable = (defects.data ?? []).some(
    (each) => openFor(openRepairs, each.defectRecordId) === null,
  );
  const returnsNow = openRepairs.length > 0 && !dispatchingMore;
  const problem = defect === null ? null : qtyProblem(defect, qty);

  const clearScan = () => {
    setScanned(null);
    setDefectId(null);
    setExecutionId(null);
    setQty('');
    setResult(null);
    setDispatchingMore(false);
    scanField.focus();
  };

  const scanMissed =
    scanned !== null &&
    ((lot.isSuccess && lot.data === null) || (defects.isSuccess && defects.data.length === 0));

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  useAdvanceTo(defect !== null && alreadyOpen === null, qtySection);
  useAdvanceTo(execution !== null, resultSection);

  useBackStep(scanned !== null, clearScan);

  const startedWork = scanned !== null;

  if (!online && !startedWork) {
    return (
      <div className="repair">
        <AlertBanner variant="warning" title={t.offline.title}>
          {t.offline.description}
        </AlertBanner>
      </div>
    );
  }

  const qtyMessage = (): string | undefined => {
    if (defect === null || problem === null || (qty.trim() === '' && !typing)) {
      return undefined;
    }

    if (problem === 'overDefect') {
      return t.qty.overDefect(String(defect.defectQty));
    }

    return t.qty[problem];
  };

  const submitDispatch = async () => {
    if (!online || defect === null || worker === null || alreadyOpen !== null) {
      return;
    }

    await dispatch
      .mutateAsync({
        workerNo: worker.workerNo,
        ...attempt.take(
          `dispatch:${String(defect.defectRecordId)}:${String(Number(qty.trim()))}`,
          () => toDispatchBody(defect, qty, new Date().toISOString()),
        ),
      })
      .then(() => {
        attempt.drop();
        setDone(t.dispatch.done);
        clearScan();
      })
      .catch(attempt.dropIfRefused);
  };

  const submitReturn = async () => {
    if (!online || execution === null || result === null || worker === null || lotId === null) {
      return;
    }

    await returning
      .mutateAsync({
        repairExecutionId: execution.repairExecutionId,
        workerNo: worker.workerNo,
        ...attempt.take(`return:${String(execution.repairExecutionId)}:${result}`, () =>
          toReturnBody(new Date().toISOString(), result),
        ),
      })
      .then(() => {
        attempt.drop();
        setDone(t.return.done);
        clearScan();
      })
      .catch(attempt.dropIfRefused);
  };

  const scannedCard = (
    <>
      {lot.isError ? (
        <FailureBanner variant="error" title={failureText(lot.error, t.scan.loadFailed)} />
      ) : null}
      {lot.isSuccess && lot.data === null ? (
        <AlertBanner variant="warning" title={t.scan.notFound(scanned ?? '')} />
      ) : null}
    </>
  );

  const defectCard = (record: DefectRecord) => (
    <Card bordered>
      <Card.Body className="card-body repair__card">
        <strong data-full-lot={lot.data?.lotNo}>{lot.data?.lotNo}</strong>
        <p className="repair__note">{item.data?.itemCode ?? ''}</p>
        <p>{t.defect.qty(String(record.defectQty), uomLabelOf(uoms.data, record.uomId))}</p>
        {codeLabel(defectCodes, record) === '' ? null : <p>{codeLabel(defectCodes, record)}</p>}
        <p className="repair__note">{t.defect.detectedAt(stamp(record.detectedAt))}</p>
      </Card.Body>
    </Card>
  );

  const dispatchPanel = (
    <section className="repair__panel" aria-label={t.work.dispatch}>
      <h2>{t.work.dispatch}</h2>
      {scopedOpen.isError ? (
        <FailureBanner variant="error" title={failureText(scopedOpen.error, t.open.loadFailed)} />
      ) : null}
      {defects.isError ? (
        <FailureBanner variant="error" title={failureText(defects.error, t.defect.loadFailed)} />
      ) : null}
      {defects.isSuccess && defects.data.length === 0 ? (
        <>
          <AlertBanner variant="warning" title={t.defect.none(scanned ?? '')} />
          <p className="repair__note">{t.defect.window(DEFECT_WINDOW_DAYS)}</p>
        </>
      ) : null}

      {defects.data !== undefined && defects.data.length > 1 ? (
        <section className="repair__section">
          <h2>{t.defect.pick}</h2>
          <ul className="list-box list-box--rows">
            {defects.data.map((each) => (
              <li key={each.defectRecordId}>
                <Card
                  bordered
                  interactive
                  onClick={() => {
                    setDefectId(each.defectRecordId);
                    setQty('');
                  }}
                >
                  <Card.Body className="card-body repair__pick">
                    {codeLabel(defectCodes, each) === '' ? null : (
                      <strong>{codeLabel(defectCodes, each)}</strong>
                    )}
                    <p>{t.defect.qty(String(each.defectQty), uomLabelOf(uoms.data, each.uomId))}</p>
                    {each.defectRecordId === defectId ? (
                      <Chip status="success">{t.defect.picked}</Chip>
                    ) : null}
                  </Card.Body>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {defect === null ? null : (
        <>
          {defectCard(defect)}

          {alreadyOpen === null ? (
            <section className="repair__section" ref={qtySection}>
              <h2>{t.qty.label}</h2>
              <TextField
                label={required(t.qty.label)}
                inputMode="none"
                size="xl"
                fullWidth
                value={qty}
                onChange={(event) => {
                  setTyping(true);
                  setQty(event.target.value);
                }}
                onFocus={() => {
                  setKeypadOpen(true);
                }}
                error={qtyMessage()}
              />
            </section>
          ) : (
            <AlertBanner variant="warning" title={t.dispatch.already}>
              {t.dispatch.alreadyAt(stamp(alreadyOpen.startedAt))}
            </AlertBanner>
          )}

          {dispatch.error === null || dispatch.error === undefined ? null : isAlreadyOpen(
              toApiError(dispatch.error),
            ) ? (
            <AlertBanner variant="warning" title={t.dispatch.already} />
          ) : (
            <AlertBanner variant="error" title={saveRefusal(dispatch.error) ?? t.dispatch.failed} />
          )}
          <div className="action-bar">
            <Button
              className="repair__submit"
              variant="filled"
              size="2xl"
              loading={dispatch.isPending}
              disabled={
                !online ||
                !canDispatch(
                  { defect, qty, openExecutions: scopedOpen.data ?? [] },
                  worker !== null,
                )
              }
              onClick={() => void submitDispatch()}
            >
              {t.dispatch.submit}
            </Button>
          </div>
        </>
      )}
      {openRepairs.length === 0 ? null : (
        <Button
          variant="outlined"
          size="lg"
          onClick={() => {
            setDispatchingMore(false);
          }}
        >
          {t.work.return}
        </Button>
      )}
    </section>
  );

  const returnPanel = (
    <section className="repair__panel" aria-label={t.work.return}>
      <h2>{t.work.return}</h2>
      {scopedOpen.data !== undefined && scopedOpen.data.length > 1 ? (
        <ul className="list-box list-box--rows">
          {scopedOpen.data.map((each) => (
            <li key={each.repairExecutionId}>
              <Card
                bordered
                interactive
                onClick={() => {
                  setExecutionId(each.repairExecutionId);
                }}
              >
                <Card.Body className="card-body repair__pick">
                  <strong>{`${String(each.repairQty)} ${uomLabelOf(uoms.data, each.uomId)}`}</strong>
                  <p>{stamp(each.startedAt)}</p>
                  {each.repairExecutionId === executionId ? (
                    <Chip status="success">{t.open.picked}</Chip>
                  ) : null}
                </Card.Body>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}

      {execution === null ? null : (
        <>
          <Card bordered>
            <Card.Body className="card-body repair__card">
              <strong data-full-lot={lot.data?.lotNo}>{lot.data?.lotNo}</strong>
              <p>{`${String(execution.repairQty)} ${uomLabelOf(uoms.data, execution.uomId)}`}</p>
              <p className="repair__note">{t.dispatch.alreadyAt(stamp(execution.startedAt))}</p>
            </Card.Body>
          </Card>

          <section className="repair__section" ref={resultSection}>
            <h2>{t.return.legend}</h2>
            <div className="repair__results">
              <Button
                variant={result === SUCCEEDED ? 'filled' : 'outlined'}
                size="xl"
                onClick={() => {
                  setResult(SUCCEEDED);
                }}
              >
                {t.return.succeeded}
              </Button>
              <Button
                variant={result === FAILED ? 'filled' : 'outlined'}
                size="xl"
                onClick={() => {
                  setResult(FAILED);
                }}
              >
                {t.return.failed}
              </Button>
            </div>
          </section>

          <p className="repair__note">{t.return.afterNote}</p>
          {returning.isError ? (
            <AlertBanner variant="error" title={saveRefusal(returning.error) ?? t.return.error} />
          ) : null}
          <div className="action-bar">
            <Button
              className="repair__submit"
              variant="filled"
              size="2xl"
              loading={returning.isPending}
              disabled={!online || !canReturn(execution, result, worker !== null, lotId !== null)}
              onClick={() => void submitReturn()}
            >
              {t.return.submit}
            </Button>
          </div>
        </>
      )}
      {dispatchable ? (
        <Button
          variant="outlined"
          size="lg"
          onClick={() => {
            setDispatchingMore(true);
          }}
        >
          {t.work.dispatchMore}
        </Button>
      ) : null}
    </section>
  );

  const columns: Column<RepairExecution>[] = [
    {
      key: 'qty',
      header: t.open.columns.qty,
      align: 'end',
      render: (row) => `${String(row.repairQty)} ${uomLabelOf(uoms.data, row.uomId)}`,
    },
    {
      key: 'startedAt',
      header: t.open.columns.startedAt,
      render: (row) => stamp(row.startedAt),
    },
  ];

  const padOpen = keypadOpen && defect !== null && alreadyOpen === null;

  return (
    <div className={padOpen ? 'repair docked-pad-open' : 'repair'}>
      {online ? null : <AlertBanner variant="warning" title={t.offline.duringWork} />}
      {done === null ? null : <AlertBanner variant="success" title={done} />}

      <ScanZone
        field={scanField}
        label={required(t.scan.label)}
        prompt={t.scan.placeholder}
        checking={
          (scanned !== null && lot.isPending) || (lotId !== null && scopedOpen.isPending)
            ? t.scan.loading
            : lotId !== null && !returnsNow && defects.isPending
              ? t.defect.loading
              : null
        }
      />

      {scannedCard}
      {lotId === null
        ? null
        : scopedOpen.isPending
          ? null
          : returnsNow
            ? returnPanel
            : dispatchPanel}

      <section className="repair__section">
        <h2>{t.open.legend(allOpen.data?.length ?? 0)}</h2>
        {allOpen.isError ? <AlertBanner variant="error" title={t.open.loadFailed} /> : null}
        {allOpen.data === undefined ? null : allOpen.data.length === 0 ? (
          allOpen.isSuccess ? (
            <EmptyList text={t.open.none} compact={lotId !== null} />
          ) : null
        ) : (
          <div className="repair__table">
            <Table
              caption={t.open.caption}
              columns={columns}
              rows={allOpen.data}
              getRowId={(row) => String(row.repairExecutionId)}
              density="compact"
            />
          </div>
        )}
      </section>

      <ScanReplaceDialog field={scanField} />

      {!padOpen ? null : (
        <DockedNumberPad
          head={t.qty.label}
          value={qty}
          onChange={(next) => {
            setTyping(true);
            setQty(next);
          }}
          onClose={() => {
            setKeypadOpen(false);
          }}
          max={defect.defectQty}
          allowDecimal
        />
      )}
    </div>
  );
};
