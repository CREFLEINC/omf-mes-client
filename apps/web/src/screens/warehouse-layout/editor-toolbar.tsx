import { Button, Checkbox, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.warehouseLayout;

export const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const ZOOM_FIT = 1;

export const zoomIn = (zoom: number): number => ZOOM_STEPS.find((step) => step > zoom) ?? zoom;

export const zoomOut = (zoom: number): number =>
  [...ZOOM_STEPS].reverse().find((step) => step < zoom) ?? zoom;

export interface EditorToolbarProps {
  uploadLabel: string;
  uploadLoading: boolean;
  uploadDisabled: boolean;
  onUpload: () => void;
  resetDisabled: boolean;
  onReset: () => void;
  autoNext: boolean;
  onAutoNextChange: (value: boolean) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
}

export const EditorToolbar = ({
  uploadLabel,
  uploadLoading,
  uploadDisabled,
  onUpload,
  resetDisabled,
  onReset,
  autoNext,
  onAutoNextChange,
  zoom,
  onZoomChange,
}: EditorToolbarProps) => (
  <div className="layout-editor-toolbar" role="toolbar" aria-label={t.editor.toolbar}>
    <Button
      variant="outlined"
      size="sm"
      loading={uploadLoading}
      disabled={uploadDisabled}
      onClick={onUpload}
    >
      {uploadLabel}
    </Button>
    <Button variant="outlined" size="sm" disabled={resetDisabled} onClick={onReset}>
      {t.map.reset}
    </Button>
    <Checkbox
      checked={autoNext}
      onChange={(event) => {
        onAutoNextChange(event.target.checked);
      }}
    >
      {t.editor.autoNext}
    </Checkbox>
    <span className="layout-editor-toolbar-gap" />
    <IconButton
      size="sm"
      icon="zoom_out"
      aria-label={t.editor.zoomOut}
      disabled={zoom <= ZOOM_MIN}
      onClick={() => {
        onZoomChange(zoomOut(zoom));
      }}
    />
    <output className="layout-editor-zoom" aria-live="polite">
      {t.editor.zoomLevel(Math.round(zoom * 100))}
    </output>
    <IconButton
      size="sm"
      icon="zoom_in"
      aria-label={t.editor.zoomIn}
      disabled={zoom >= ZOOM_MAX}
      onClick={() => {
        onZoomChange(zoomIn(zoom));
      }}
    />
    <IconButton
      size="sm"
      icon="fit_screen"
      aria-label={t.editor.zoomFit}
      disabled={zoom === ZOOM_FIT}
      onClick={() => {
        onZoomChange(ZOOM_FIT);
      }}
    />
  </div>
);
