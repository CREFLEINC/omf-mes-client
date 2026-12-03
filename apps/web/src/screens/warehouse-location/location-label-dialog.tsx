import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo } from 'react';

import type { LocationLabelFields } from '../pop-location-label/label-tspl';
import { locationLabelImage } from './location-label-image';

export interface LocationLabelPreview {
  documentIssueLogId: number;
  /** 라벨에 싣는 값 — POP 위치 라벨(P-06-01)과 같은 판으로 그린다. */
  fields: LocationLabelFields;
}

export interface LocationLabelDialogProps {
  previews: readonly LocationLabelPreview[];
  onClose: () => void;
}

const t = messages.warehouseLocation;

interface LabelSource {
  /** 그림 주소. 그리지 못했으면(Canvas 없음) `null`. */
  src: string | null;
  alt: string;
  paper: { widthMm: number; heightMm: number } | null;
}

const sourceOf = (preview: LocationLabelPreview): LabelSource => ({
  ...locationLabelImage(preview.fields),
  alt: t.labelSection.alt(preview.fields.locationCode, preview.fields.issueSeq),
});

/**
 * 라벨 그림만 인쇄한다 — 화면을 통째로 찍지 않게 숨긴 틀에 그림만 한 장에 하나씩 놓고 그 틀을 인쇄한다.
 * 그림을 다 받은 뒤 인쇄해야 빈 장이 나오지 않는다.
 */
const printLabelImages = (sources: readonly LabelSource[]): void => {
  const drawn = sources.filter(
    (source): source is LabelSource & { src: string } => source.src !== null,
  );
  const paper = drawn[0]?.paper ?? null;

  if (drawn.length === 0) return;

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;';
  document.body.appendChild(frame);

  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (frameDocument === null || frameWindow === null) {
    frame.remove();
    return;
  }

  const style = frameDocument.createElement('style');
  /* 한 장에 라벨 하나 — 종이를 라벨지 크기로 잡아 드라이버가 줄이거나 늘리지 않게 한다. */
  const pageSize =
    paper === null ? '' : `size: ${String(paper.widthMm)}mm ${String(paper.heightMm)}mm; `;
  const imageSize =
    paper === null
      ? 'max-width: 100%; max-height: 100vh;'
      : `width: ${String(paper.widthMm)}mm; height: ${String(paper.heightMm)}mm;`;
  style.textContent = [
    `@page { ${pageSize}margin: 0; }`,
    'html, body { margin: 0; }',
    `img { display: block; ${imageSize} margin: 0 auto; break-after: page; }`,
    'img:last-child { break-after: auto; }',
  ].join('\n');
  frameDocument.head.appendChild(style);

  const images = drawn.map(({ src, alt }) => {
    const image = frameDocument.createElement('img');
    image.src = src;
    image.alt = alt;
    frameDocument.body.appendChild(image);
    return image;
  });

  void Promise.all(
    images.map(
      (image) =>
        new Promise<void>((resolve) => {
          if (image.complete) {
            resolve();
            return;
          }
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', () => resolve(), { once: true });
        }),
    ),
  ).then(() => {
    frameWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
    frameWindow.focus();
    frameWindow.print();
  });
};

/** 라벨 일괄 출력 — 발행한 라벨을 POP 양식 그대로 모아 보고, 한 장씩 내려받거나 그림만 인쇄한다. */
export const LocationLabelDialog = ({ previews, onClose }: LocationLabelDialogProps) => {
  const sources = useMemo(() => previews.map(sourceOf), [previews]);

  return (
    <Dialog
      className="location-dialog dialog-icon-print"
      open
      onClose={onClose}
      size="lg"
      title={t.labelPreview.title}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.close}
          </Button>
          <Button
            leadingIcon={<Icon name="print" size={18} />}
            disabled={sources.every((source) => source.src === null)}
            onClick={() => printLabelImages(sources)}
          >
            {t.labelPreview.print}
          </Button>
        </>
      }
    >
      <div className="location-label-grid">
        {previews.map((preview, index) => {
          const { src, alt } = sources[index]!;

          return (
            <figure key={preview.documentIssueLogId} className="location-label-card">
              {src === null ? (
                <div className="location-label-failed">
                  <p>{t.labelSection.imageFailed}</p>
                </div>
              ) : (
                <img src={src} alt={alt} />
              )}
              <figcaption>
                <span className="location-label-card-code">{preview.fields.locationCode}</span>
                <span className="location-label-card-seq">
                  {t.labelPreview.seq(preview.fields.issueSeq)}
                </span>
                {src !== null && (
                  <a
                    className="location-label-card-download"
                    href={src}
                    download={`${preview.fields.locationCode}.png`}
                    aria-label={t.labelSection.download}
                    title={t.labelSection.download}
                  >
                    <Icon name="download" size={20} />
                  </a>
                )}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </Dialog>
  );
};
