import { activeLocale, type Messages } from '@omf-mes/i18n';
import { LOCALES } from '@omf-mes/i18n/locales';

import type { OutboxEntry } from './queue';

type Phrase = (texts: Messages, count: number) => string;

const LABELS: ((texts: Messages) => string)[] = [
  (texts) => texts.inboundReceipt.title,
  (texts) => texts.materialPicking.record.picked,
  (texts) => texts.materialPicking.record.issued,
  (texts) => texts.materialPicking.record.unpicked,
  (texts) => texts.shopfloorReceipt.record.received,
  (texts) => texts.productReceipt.record.received,
  (texts) => texts.productReceipt.record.putaway,
  (texts) => texts.putaway.record,
  (texts) => texts.temporaryPutaway.record,
  (texts) => texts.stockTransfer.record.shipped,
  (texts) => texts.stockTransfer.record.arrived,
  (texts) => texts.stockTransfer.record.moved,
  (texts) => texts.materialReturn.pda.title,
  (texts) => texts.physicalCount.record.counted,
  (texts) => texts.inboundVariance.record,
  (texts) => texts.recycleEntry.record,
  (texts) => texts.equipmentInspection.record,
  (texts) => texts.equipmentFailureReport.record.report,
  (texts) => texts.equipmentFailureReport.record.photo,
];

const SUMMARY_PHRASES: Phrase[] = [
  (texts, count) => texts.taskFlow.record.andMore('', count).trim(),
  (texts, count) => texts.materialPicking.cart.count(count),
  (texts, count) => texts.materialPicking.bags.count(count),
  (texts, count) => texts.taskFlow.record.count(count),
  (texts, count) => texts.putaway.direct.lotCount(count),
];

const QTY_PHRASES: Phrase[] = [(texts, count) => texts.outboxRejections.pieces(count)];

const activeTexts = (): Messages => LOCALES[activeLocale()] as Messages;

const otherTexts = (): Messages => (activeLocale() === 'ko' ? LOCALES.vi : LOCALES.ko) as Messages;

const FORMER_RECEIVE_LABEL = '입하 등록(박스 받기)';

const labelInActive = (label: string): string => {
  if (label === FORMER_RECEIVE_LABEL) return activeTexts().inboundReceipt.title;

  const phrase = LABELS.find((each) => each(otherTexts()) === label);

  return phrase === undefined ? label : phrase(activeTexts());
};

const countsInActive = (text: string, phrases: readonly Phrase[]): string => {
  for (const phrase of phrases) {
    const shape = new RegExp(
      `(?<!\\S)${phrase(otherTexts(), 0).replace('0', '(\\d+)')}(?!\\S)`,
      'u',
    );
    const found = shape.exec(text);

    if (found !== null) return text.replace(shape, phrase(activeTexts(), Number(found[1])));
  }

  return text;
};

export const entryInActiveLanguage = <Entry extends Omit<OutboxEntry, 'file'>>(
  entry: Entry,
): Entry => ({
  ...entry,
  label: labelInActive(entry.label),
  ...(entry.summary === undefined
    ? {}
    : { summary: countsInActive(entry.summary, SUMMARY_PHRASES) }),
  ...(entry.qtyText === undefined ? {} : { qtyText: countsInActive(entry.qtyText, QTY_PHRASES) }),
});
