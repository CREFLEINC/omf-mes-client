import { renderTsplPreview, tsplPaperMm } from '../../patterns/label/tspl-preview';
import {
  buildLocationLabelBytes,
  type LocationLabelFields,
} from '../pop-location-label/label-tspl';

export interface LocationLabelImage {
  src: string | null;
  paper: { widthMm: number; heightMm: number } | null;
}

export const locationLabelImage = (fields: LocationLabelFields): LocationLabelImage => {
  let bytes: Uint8Array;

  try {
    bytes = buildLocationLabelBytes(fields);
  } catch {
    return { src: null, paper: null };
  }

  return { src: renderTsplPreview(bytes), paper: tsplPaperMm(bytes) };
};
