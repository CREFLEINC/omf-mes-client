import { TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { MARKER_MIN_SIZE, type MarkerShape } from './layout-draft';

const t = messages.warehouseLayout;

const MIN_PERCENT = Math.round(MARKER_MIN_SIZE * 100);

export interface MarkerShapeFieldsProps {
  shape: MarkerShape;
  disabled: boolean;
  onChange: (shape: Partial<MarkerShape>) => void;
}

const toPercent = (ratio: number): string => String(Math.round(ratio * 1000) / 10);

interface NumberCellProps {
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onCommit: (value: number) => void;
}

const NumberCell = ({ label, value, min, max, step, disabled, onCommit }: NumberCellProps) => {
  const [text, setText] = useState<string | null>(null);

  return (
    <TextField
      size="sm"
      type="number"
      containerClassName="no-optional-mark"
      label={label}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={text ?? value}
      onChange={(event) => {
        setText(event.target.value);
        const parsed = Number(event.target.value);
        if (event.target.value !== '' && Number.isFinite(parsed)) onCommit(parsed);
      }}
      onBlur={() => {
        setText(null);
      }}
    />
  );
};

export const MarkerShapeFields = ({ shape, disabled, onChange }: MarkerShapeFieldsProps) => (
  <div className="marker-shape-fields" role="group" aria-label={t.map.shape}>
    <NumberCell
      label={t.map.width}
      value={toPercent(shape.width)}
      min={MIN_PERCENT}
      max={100}
      step={1}
      disabled={disabled}
      onCommit={(value) => {
        onChange({ width: value / 100 });
      }}
    />
    <NumberCell
      label={t.map.height}
      value={toPercent(shape.height)}
      min={MIN_PERCENT}
      max={100}
      step={1}
      disabled={disabled}
      onCommit={(value) => {
        onChange({ height: value / 100 });
      }}
    />
    <NumberCell
      label={t.map.rotation}
      value={String(shape.rotation)}
      min={0}
      max={359}
      step={15}
      disabled={disabled}
      onCommit={(value) => {
        onChange({ rotation: value });
      }}
    />
  </div>
);
