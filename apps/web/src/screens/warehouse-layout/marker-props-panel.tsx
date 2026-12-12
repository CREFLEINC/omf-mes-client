import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { locationShownName } from '../../patterns/location-tree';
import { levelNameOf } from '../../patterns/location-tree-cell';
import type { MarkerShape } from './layout-draft';
import { MarkerShapeFields } from './marker-shape-fields';
import type { LocationView } from './types';

const t = messages.warehouseLayout;

export interface MarkerPropsPanelProps {
  location: LocationView | undefined;
  marker: MarkerShape | undefined;
  disabled: boolean;
  onShapeChange: (shape: Partial<MarkerShape>) => void;
  onRemove: () => void;
}

export const MarkerPropsPanel = ({
  location,
  marker,
  disabled,
  onShapeChange,
  onRemove,
}: MarkerPropsPanelProps) => (
  <section className="layout-editor-props" aria-label={t.editor.props}>
    {location === undefined ? (
      <p className="field-note">{t.editor.propsEmpty}</p>
    ) : (
      <>
        <div className="layout-editor-props-head">
          <strong>{locationShownName(location)}</strong>
          <span className="field-note">
            {[location.locationCode, levelNameOf(location)].filter(Boolean).join(' · ')}
          </span>
        </div>
        {marker === undefined ? (
          <p className="field-note">{t.editor.propsNotPlaced}</p>
        ) : (
          <>
            <MarkerShapeFields shape={marker} disabled={disabled} onChange={onShapeChange} />
            <Button variant="outlined" size="sm" disabled={disabled} onClick={onRemove}>
              {t.map.remove}
            </Button>
          </>
        )}
      </>
    )}
  </section>
);
