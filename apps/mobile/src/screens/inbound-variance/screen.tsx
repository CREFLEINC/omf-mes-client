import {
  AlertBanner,
  Chip,
  Dialog,
  Icon,
  Radio,
  RadioGroup,
  Select,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';
import { Link } from 'react-router';

import { useAdvanceTo } from '../../patterns/advance-to';
import { Button } from '../../patterns/button';
import '../../patterns/confirm-dialog.css';
import { Card } from '../../patterns/card';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { useCodeValues } from '../../patterns/code-values';
import { ListLoading } from '../../patterns/list-loading';
import { uomLabelOf, useItem, useUomCodes } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { QtyPanel } from '../../patterns/qty-panel';
import { ResultHead } from '../../patterns/result-head';
import { TaskHeader } from '../../patterns/task-header';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import {
  INBOUND_VARIANCE_REASON,
  INBOUND_VARIANCE_TYPE,
  useInboundReceipts,
  useKnownVariances,
  useReceiptLines,
} from './queries';
import {
  canSubmit,
  qtyProblem,
  toOutboxDraft,
  type InboundReceipt,
  type InboundReceiptLine,
  type VarianceDraft,
} from './variance';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.inboundVariance;
const required = messages.common.required;

type Outcome = 'queued' | 'sent' | 'rejected';

const emptyDraft: VarianceDraft = {
  line: null,
  varianceTypeCode: '',
  varianceQty: '',
  reasonCode: '',
};

export const InboundVarianceScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, countPending, isRejected } = useOutbox();
  const { worker } = useWorkerSession();

  const [search, setSearch] = useState('');
  const [receipt, setReceipt] = useState<InboundReceipt | null>(null);
  const [draft, setDraft] = useState<VarianceDraft>(emptyDraft);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);
  const formSection = useRef<HTMLDivElement | null>(null);

  const patch = (next: Partial<VarianceDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
  };

  useAdvanceTo(draft.line !== null, formSection);

  useBackStep(draft.line !== null, () => {
    setDraft(emptyDraft);
  });

  const receipts = useInboundReceipts(search);
  const lines = useReceiptLines(receipt?.inboundReceiptId ?? null);
  const known = useKnownVariances(draft.line?.inboundReceiptLineId ?? null);
  const types = useCodeValues(INBOUND_VARIANCE_TYPE);
  const reasons = useCodeValues(INBOUND_VARIANCE_REASON);
  const item = useItem(draft.line?.itemId ?? null);
  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  const uom = uomOf(draft.line?.uomId);
  const ready = canSubmit(draft, worker !== null);
  const pending = countPending(t.record);

  const qtyMessage = (): string | undefined => {
    const problem = qtyProblem(draft.varianceQty);

    return problem === null || draft.varianceQty === '' ? undefined : t.form[problem];
  };

  const restart = () => {
    setReceipt(null);
    setDraft(emptyDraft);
    setAsking(false);
    setOutcome(null);
    setSaveFailed(false);
  };

  const submit = async () => {
    const line = draft.line;

    setAsking(false);

    if (worker === null || line === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const entry = toOutboxDraft(draft, line, new Date(), worker.workerNo);

      try {
        await enqueue(entry);
      } catch {
        setSaveFailed(true);
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === entry.idempotencyKey;

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(entry.idempotencyKey)
      ) {
        setOutcome('rejected');
        return;
      }

      setOutcome(result === null || result.remaining.some(mine) ? 'queued' : 'sent');
    } finally {
      inFlight.current = false;
    }
  };

  if (outcome !== null) {
    return (
      <div className="variance">
        {outcome === 'sent' ? (
          <ResultHead tone="success" title={t.sent.title} description={t.sent.description} />
        ) : null}
        {outcome === 'queued' ? (
          <ResultHead tone="pending" title={t.queued.title} description={t.queued.description} />
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <BottomActionBar primary={{ label: t.another, onClick: restart }} />
      </div>
    );
  }

  const submitLock = ready
    ? undefined
    : draft.varianceTypeCode === ''
      ? t.form.typeRequired
      : qtyProblem(draft.varianceQty) !== null
        ? draft.varianceQty === ''
          ? t.form.empty
          : t.form.qtyFix
        : undefined;

  const padOpen = keypadOpen && draft.line !== null;

  return (
    <div
      className={
        padOpen
          ? 'variance with-bottom-action-bar docked-pad-open'
          : 'variance with-bottom-action-bar'
      }
    >
      {draft.line === null ? null : (
        <TaskHeader
          fields={[]}
          action={{
            icon: 'swap_horiz',
            label: t.receipt.change,
            onClick: () => {
              setDraft(emptyDraft);
            },
          }}
          details={
            <>
              <p className="variance__note">{t.form.qtyNote}</p>
              <p className="variance__note">{t.form.noExpectedQty}</p>
              <p className="variance__note">{t.form.reasonOptional}</p>
            </>
          }
        >
          <div className="variance__card">
            <strong className="variance__item">
              {item.data === undefined
                ? String(draft.line.itemId)
                : `${item.data.itemCode} ${item.data.itemName}`}
            </strong>
            {item.isError ? <p className="variance__note">{t.receipt.itemLoadFailed}</p> : null}
            <p className="variance__chosen">
              {t.receipt.chosen(draft.line.lineNo, `${String(draft.line.receivedQty)} ${uom}`)}
            </p>
            {receipt === null ? null : (
              <p className="variance__receipt">{receipt.inboundReceiptNo}</p>
            )}
          </div>
        </TaskHeader>
      )}

      {draft.line !== null ? null : (
        <section className="variance__section">
          <h2>{t.receipt.legend}</h2>
          <TextField
            label={t.receipt.searchLabel}
            placeholder={t.receipt.searchPlaceholder}
            size="xl"
            fullWidth
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setReceipt(null);
              setDraft(emptyDraft);
            }}
          />
          {receipts.isPending ? <ListLoading label={t.receipt.loading} /> : null}
          {receipts.isError ? (
            <FailureBanner
              variant="error"
              title={failureText(receipts.error, t.receipt.loadFailed)}
            />
          ) : null}
          {receipts.isSuccess && receipts.data.length === 0 ? (
            <p className="variance__note">{t.receipt.none}</p>
          ) : null}
          {receipts.data === undefined ? null : (
            <div className="variance__field">
              <label htmlFor="variance-receipt">{t.receipt.pickLabel}</label>
              <Select
                id="variance-receipt"
                placeholder={t.receipt.pickPlaceholder}
                size="xl"
                value={receipt === null ? null : String(receipt.inboundReceiptId)}
                onChange={(value) => {
                  setReceipt(
                    receipts.data.find((each) => each.inboundReceiptId === Number(value)) ?? null,
                  );
                  setDraft(emptyDraft);
                }}
                options={receipts.data.map((each) => ({
                  value: String(each.inboundReceiptId),
                  label: each.inboundReceiptNo,
                }))}
              />
            </div>
          )}

          {receipt === null ? null : (
            <>
              {lines.isPending ? <ListLoading label={t.receipt.linesLoading} /> : null}
              {lines.isError ? (
                <AlertBanner variant="error" title={t.receipt.linesLoadFailed} />
              ) : null}
              {lines.isSuccess && lines.data.length === 0 ? (
                <AlertBanner variant="warning" title={t.receipt.linesNone} />
              ) : null}
              <ul className="list-box list-box--rows">
                {(lines.data ?? []).map((line: InboundReceiptLine) => (
                  <li key={line.inboundReceiptLineId}>
                    <Card
                      bordered
                      interactive
                      onClick={() => {
                        patch({ line });
                      }}
                    >
                      <Card.Body className="card-body variance__line">
                        <strong>{t.receipt.lineNo(line.lineNo)}</strong>
                        <p>
                          {t.receipt.lineQty(`${String(line.receivedQty)} ${uomOf(line.uomId)}`)}
                        </p>
                        {draft.line?.inboundReceiptLineId === line.inboundReceiptLineId ? (
                          <Chip status="success">{t.receipt.linePicked}</Chip>
                        ) : null}
                      </Card.Body>
                    </Card>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {draft.line === null ? null : (
        <>
          <section className="variance__section">
            <h2>{t.known.legend}</h2>
            {known.isPending ? <ListLoading label={t.known.loading} rows={2} /> : null}
            {known.isError ? <AlertBanner variant="error" title={t.known.loadFailed} /> : null}
            {known.isSuccess && known.data.length === 0 ? (
              <p className="variance__note">{t.known.none}</p>
            ) : null}
            <ul className="variance__known">
              {(known.data ?? []).map((each) => (
                <li key={each.inboundVarianceId}>
                  {t.known.item(
                    types.data?.find((value) => value.code === each.varianceTypeCode)?.name ??
                      each.varianceTypeCode,
                    `${String(each.varianceQty)} ${uomOf(each.uomId)}`,
                  )}
                </li>
              ))}
            </ul>
            {pending === 0 ? null : (
              <AlertBanner variant="warning" title={t.known.pending(pending)} />
            )}
          </section>

          <section className="variance__section" ref={formSection}>
            <h2 className="variance__hidden">{t.form.legend}</h2>
            <div className="variance__choices">
              <p id="variance-type-label">{required(t.form.typeLabel)}</p>
              <RadioGroup
                name="variance-type"
                aria-labelledby="variance-type-label"
                value={draft.varianceTypeCode === '' ? undefined : draft.varianceTypeCode}
                onChange={(value) => {
                  patch({ varianceTypeCode: value });
                }}
              >
                {(types.data ?? []).map((each) => (
                  <Radio key={each.code} value={each.code}>
                    {each.name}
                  </Radio>
                ))}
              </RadioGroup>
            </div>
            {types.isError ? <p className="variance__note">{t.form.typeLoadFailed}</p> : null}

            <QtyPanel
              id="variance-qty"
              label={required(t.form.qtyLabel)}
              value={draft.varianceQty}
              unit={uom}
              padLabel={t.form.pad}
              onChange={(value) => {
                patch({ varianceQty: value });
              }}
              onFocus={() => {
                setKeypadOpen(true);
              }}
              error={qtyMessage()}
            />

            <div className="variance__field">
              <label htmlFor="variance-reason">{t.form.reasonLabel}</label>
              <Select
                id="variance-reason"
                placeholder={t.form.reasonPlaceholder}
                size="lg"
                value={draft.reasonCode === '' ? null : draft.reasonCode}
                onChange={(value) => {
                  patch({ reasonCode: String(value) });
                }}
                options={(reasons.data ?? []).map((each) => ({
                  value: each.code,
                  label: each.name,
                }))}
              />
              {reasons.isError ? <p className="variance__note">{t.form.reasonLoadFailed}</p> : null}
            </div>

            {saveFailed ? (
              <AlertBanner variant="error" title={t.saveFailed.title}>
                {t.saveFailed.description}
              </AlertBanner>
            ) : null}
          </section>

          <BottomActionBar
            prompt={
              <p className="variance__irreversible">
                <Icon name="info" size={16} />
                <span>{t.form.irreversible}</span>
              </p>
            }
            primary={{
              label: t.submit,
              disabled: !ready,
              lockReason: submitLock,
              onClick: () => {
                setAsking(true);
              },
            }}
          />
        </>
      )}

      <Dialog
        open={asking}
        onClose={() => {
          setAsking(false);
        }}
        title={t.confirm.title}
        size="sm"
        className="confirm-dialog"
        closeOnBackdropClick={false}
        footer={
          <>
            <Button
              variant="outlined"
              size="lg"
              className="confirm-dialog__action"
              onClick={() => {
                setAsking(false);
              }}
            >
              {t.confirm.cancel}
            </Button>
            <Button
              variant="filled"
              size="lg"
              className="confirm-dialog__action"
              onClick={() => void submit()}
            >
              {t.confirm.proceed}
            </Button>
          </>
        }
      >
        {t.confirm.body}
      </Dialog>

      {!padOpen ? null : (
        <DockedNumberPad
          head={t.form.qtyLabel}
          fieldId="variance-qty"
          value={draft.varianceQty}
          onChange={(value) => {
            patch({ varianceQty: value });
          }}
          onClose={() => {
            setKeypadOpen(false);
          }}
          allowDecimal
        />
      )}
    </div>
  );
};
