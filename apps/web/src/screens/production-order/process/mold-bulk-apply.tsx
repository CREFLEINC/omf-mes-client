import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import type { ReferenceSource } from '../../../patterns/reference-picker';
import { PagedSelect, Select } from '../../../patterns/select';

const t = messages.erpWoAssign.moldBulk;

export interface MoldBulkLine {
  id: string;
  name: string;
  count: number;
}

export const MoldBulkApply = ({
  linesOf,
  source,
  disabled,
  onApply,
}: {
  linesOf: () => MoldBulkLine[];
  source: ReferenceSource | null;
  disabled: boolean;
  onApply: (lineId: string, mold: { id: string; label: string }) => number;
}) => {
  const [lines, setLines] = useState<MoldBulkLine[] | null>(null);
  const [lineId, setLineId] = useState('');
  const reasonId = useId();
  const [mold, setMold] = useState<{ value: string; label: string } | null>(null);
  const [status, setStatus] = useState('');
  const line = lines?.find((item) => item.id === lineId);

  return (
    <>
      <Button
        size="sm"
        variant="outlined"
        disabled={disabled || source === null}
        aria-haspopup="dialog"
        onClick={() => {
          const found = linesOf();
          setLines(found);
          setLineId(found.length === 1 ? found[0]!.id : '');
          setMold(null);
          setStatus('');
        }}
      >
        {t.button}
      </Button>
      {status && (
        <p className="field-note erp-wo-mold-bulk-status" role="status">
          {status}
        </p>
      )}
      {lines !== null && (
        <Dialog
          open
          size="sm"
          title={t.title}
          onClose={() => setLines(null)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setLines(null)}>
                {messages.erpWoAssign.common.cancel}
              </Button>
              <span id={reasonId} className="visually-hidden">
                {line === undefined || mold === null ? t.chooseBoth : ''}
              </span>
              <Button
                disabled={line === undefined || mold === null}
                aria-describedby={reasonId}
                onClick={() => {
                  if (line === undefined || mold === null) return;
                  const applied = onApply(line.id, { id: mold.value, label: mold.label });
                  setStatus(
                    applied > 0
                      ? t.applied(line.name, applied, mold.label)
                      : t.noneNeeded(line.name),
                  );
                  setLines(null);
                }}
              >
                {t.apply}
              </Button>
            </>
          }
        >
          {lines.length === 0 ? (
            <p className="dialog-text">{t.noLines}</p>
          ) : (
            <div className="form-grid erp-wo-mold-bulk-form">
              <label className="field-cell">
                <span className="field-label">{t.line}</span>
                <Select
                  size="md"
                  aria-label={t.lineLabel}
                  placeholder={t.linePlaceholder}
                  options={lines.map((item) => ({
                    value: item.id,
                    label: t.lineOption(item.name, item.count),
                  }))}
                  value={lineId === '' ? null : lineId}
                  onChange={(value) => setLineId(value)}
                />
              </label>
              <label className="field-cell">
                <span className="field-label">{t.mold}</span>
                <PagedSelect
                  size="md"
                  aria-label={t.moldLabel}
                  placeholder={t.moldPlaceholder}
                  queryKey={['production-order', 'mold-bulk', ...(source?.key ?? [])]}
                  fetchPage={async (query, page) => {
                    if (source === null) return { options: [], total: 0 };
                    const found = await source.search(query, page, '');
                    return {
                      options: found.items.map((item) => ({
                        value: String(item.id),
                        label: `${item.name} (${item.code})`,
                      })),
                      total: found.total,
                    };
                  }}
                  value={mold?.value ?? null}
                  selectedOption={mold}
                  onOptionChange={(option) => setMold(option)}
                />
              </label>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
};
