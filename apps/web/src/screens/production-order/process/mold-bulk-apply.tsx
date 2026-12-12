import { Button, Dialog } from '@crefle/web-ui';
import { useId, useState } from 'react';

import type { ReferenceSource } from '../../../patterns/reference-picker';
import { PagedSelect, Select } from '../../../patterns/select';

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
        금형 일괄 적용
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
          title="금형 라인 일괄 적용"
          onClose={() => setLines(null)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setLines(null)}>
                취소
              </Button>
              <span id={reasonId} className="visually-hidden">
                {line === undefined || mold === null ? '생산 라인과 금형을 고르세요' : ''}
              </span>
              <Button
                disabled={line === undefined || mold === null}
                aria-describedby={reasonId}
                onClick={() => {
                  if (line === undefined || mold === null) return;
                  const applied = onApply(line.id, { id: mold.value, label: mold.label });
                  setStatus(
                    applied > 0
                      ? `${line.name} W/O ${applied}건에 금형을 넣었습니다(${mold.label}). [배정 저장]으로 저장하세요.`
                      : `${line.name}에는 금형이 필요한 W/O가 없습니다.`,
                  );
                  setLines(null);
                }}
              >
                적용
              </Button>
            </>
          }
        >
          {lines.length === 0 ? (
            <p className="dialog-text">금형이 필요한 W/O에 생산 라인이 정해져 있지 않습니다.</p>
          ) : (
            <div className="form-grid erp-wo-mold-bulk-form">
              <label className="field-cell">
                <span className="field-label">생산 라인</span>
                <Select
                  size="md"
                  aria-label="금형을 넣을 생산 라인"
                  placeholder="생산 라인을 선택하세요"
                  options={lines.map((item) => ({
                    value: item.id,
                    label: `${item.name} (W/O ${item.count}건)`,
                  }))}
                  value={lineId === '' ? null : lineId}
                  onChange={(value) => setLineId(value)}
                />
              </label>
              <label className="field-cell">
                <span className="field-label">금형</span>
                <PagedSelect
                  size="md"
                  aria-label="넣을 금형"
                  placeholder="금형을 선택하세요"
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
