import { Button, Dialog, Radio, RadioGroup } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { ko, vi } from '@omf-mes/i18n/locales';
import { QrCode } from '@omf-mes/ui';
import { Fragment, useId, useState } from 'react';
import { createPortal } from 'react-dom';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { linesOf, portionText, printableLots, type ShipmentRequestDetail } from './request-detail';

const t = messages.shipmentSchedule;

export type PrintLang = 'ko' | 'vi';

const LABELS = { ko: ko.shipmentSchedule.print, vi: vi.shipmentSchedule.print } as const;
const BU_LABELS = { ko: ko.shipmentSchedule.bu012, vi: vi.shipmentSchedule.bu012 } as const;

export interface PrintNames {
  customer: string;
  shipToPartner: string;
  businessUnit: string;
  item: (itemId: number) => string;
  printedBy: string;
}

export interface ShipmentRequestSheetProps {
  detail: ShipmentRequestDetail;
  names: PrintNames;
  lang: PrintLang;
  printedAt: string;
}

export const ShipmentRequestSheet = ({
  detail,
  names,
  lang,
  printedAt,
}: ShipmentRequestSheetProps) => {
  const l = LABELS[lang];
  const b = BU_LABELS[lang];
  const lots = printableLots(detail);

  return (
    <article className="ship-print" lang={lang}>
      <header className="ship-print__head">
        <div>
          <h1 className="ship-print__title">{l.title}</h1>
          <p className="ship-print__no">{detail.shipmentRequestNo}</p>
          <p className="ship-print__hint">{l.scanHint}</p>
        </div>
        <div className="ship-print__qr">
          <QrCode value={detail.code} size="42mm" label={l.qrLabel} />
          <span>{detail.code}</span>
        </div>
      </header>

      <table className="ship-print__table">
        <tbody>
          <tr>
            <th scope="row">{l.shipmentRequestNo}</th>
            <td>{detail.shipmentRequestNo}</td>
            <th scope="row">{l.shipDate}</th>
            <td>{detail.requestedShipDate}</td>
          </tr>
          <tr>
            <th scope="row">{l.customer}</th>
            <td>{names.customer}</td>
            <th scope="row">{l.shipToPartner}</th>
            <td>{names.shipToPartner}</td>
          </tr>
          <tr>
            <th scope="row">{l.salesOrder}</th>
            <td>{detail.salesOrderNo ?? '—'}</td>
            <th scope="row">{b.printBusinessUnit}</th>
            <td>{names.businessUnit}</td>
          </tr>
          <tr>
            <th scope="row">{l.printedBy}</th>
            <td colSpan={3}>{l.printedByValue(printedAt, names.printedBy)}</td>
          </tr>
        </tbody>
      </table>

      <h2 className="ship-print__section">{l.items}</h2>
      <table className="ship-print__table">
        <thead>
          <tr>
            <th scope="col">{l.lineNo}</th>
            <th scope="col">{l.item}</th>
            <th scope="col">{l.uom}</th>
            <th scope="col">{l.target}</th>
            <th scope="col">{l.inspection}</th>
            <th scope="col">{b.printWarehouse}</th>
          </tr>
        </thead>
        <tbody>
          {linesOf(detail).map((line) => (
            <tr key={line.shipmentRequestLineId}>
              <td data-align="end">{line.lineNo}</td>
              <td>{names.item(line.itemId)}</td>
              <td>{line.uomCode}</td>
              <td className="ship-print__num" data-align="end">
                {line.allocatedQty}
              </td>
              <td data-align="center">
                {line.shippingInspectionRequired ? l.inspectionRequired : l.inspectionNotRequired}
              </td>
              <td>
                {line.warehouse === null || line.warehouse === undefined
                  ? b.warehouseUnassigned
                  : b.warehouse(line.warehouse.warehouseName, line.warehouse.plantName)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="ship-print__section">{l.lots}</h2>
      {lots.length === 0 ? (
        <p>{l.noLots}</p>
      ) : (
        <table className="ship-print__table">
          <thead>
            <tr>
              <th scope="col">{l.lineNo}</th>
              <th scope="col">{l.lot}</th>
              <th scope="col">{l.qty}</th>
              <th scope="col">{l.places}</th>
              <th scope="col">{l.managementCode}</th>
              <th scope="col">{l.oqc}</th>
            </tr>
          </thead>
          <tbody>
            {linesOf(detail).map((line) => {
              const mine = lots.filter((entry) => entry.line === line).map((entry) => entry.lot);
              if (mine.length === 0) return null;
              const total = mine.reduce((sum, lot) => sum + lot.pickedQty, 0);
              return (
                <Fragment key={line.shipmentRequestLineId}>
                  {mine.map((lot) => (
                    <tr key={lot.shipmentRequestLotId}>
                      <td data-align="end">{line.lineNo}</td>
                      <td>{lot.lotNo}</td>
                      <td className="ship-print__num" data-align="end">
                        {lot.pickedQty}
                      </td>
                      <td>{lot.portions.map((portion) => portionText(portion)).join(', ')}</td>
                      <td>{lot.managementCode ?? ''}</td>
                      <td data-align="center">
                        {lot.oqcLotStatus === null ? '' : l.oqcStatus[lot.oqcLotStatus]}
                      </td>
                    </tr>
                  ))}
                  <tr className="ship-print__total">
                    <td data-align="end">{line.lineNo}</td>
                    <td colSpan={5}>
                      {l.lineTotal(total, Math.max(0, total - line.allocatedQty))}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}

      <table className="ship-print__table ship-print__signatures">
        <thead>
          <tr>
            {l.signatures.map((signature) => (
              <th key={signature} scope="col">
                {signature}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {l.signatures.map((signature) => (
              <td key={signature} />
            ))}
          </tr>
        </tbody>
      </table>
      <p className="ship-print__printed">{l.footnote}</p>
    </article>
  );
};

export interface PrintPreviewDialogProps {
  detail: ShipmentRequestDetail;
  names: PrintNames;
  onClose: () => void;
  now?: Date;
}

export const PrintPreviewDialog = ({ detail, names, onClose, now }: PrintPreviewDialogProps) => {
  const [lang, setLang] = useState<PrintLang>('ko');
  const langLabelId = useId();
  const printedAt = formatPlantDateTime((now ?? new Date()).toISOString()) ?? '';
  const sheet = (
    <ShipmentRequestSheet detail={detail} names={names} lang={lang} printedAt={printedAt} />
  );

  return (
    <>
      <Dialog
        className="dialog-icon-print"
        open
        size="lg"
        title={t.printPreview.title}
        onClose={onClose}
        footer={
          <>
            <Button variant="outlined" onClick={onClose}>
              {t.printPreview.close}
            </Button>
            <Button
              onClick={() => {
                window.print();
              }}
            >
              {t.printPreview.print}
            </Button>
          </>
        }
      >
        <div className="field-cell">
          <span className="field-label" id={langLabelId}>
            {t.printPreview.language}
          </span>
          <RadioGroup
            name="ship-print-lang"
            orientation="horizontal"
            value={lang}
            aria-labelledby={langLabelId}
            onChange={(value) => setLang(value === 'vi' ? 'vi' : 'ko')}
          >
            <Radio value="ko">한국어</Radio>
            <Radio value="vi">Tiếng Việt</Radio>
          </RadioGroup>
        </div>
        <div className="ship-print-preview">{sheet}</div>
      </Dialog>
      {createPortal(<div className="sheet-print-root">{sheet}</div>, document.body)}
    </>
  );
};
