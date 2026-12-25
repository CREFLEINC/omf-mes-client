import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { PuCount, PuSeg } from '../../patterns/pop-uniform';
import { BundleLabels } from './bundle-labels';
import { useGoodsIssueBundles } from './bundles';
import { SplitLotLabels } from './split-labels';
import { useSplitMaterialLots } from './split-lots';

const t = messages.goodsIssueQr;

type LabelKind = 'split' | 'bundle';

const LabelKindSwitch = ({
  kind,
  isLocked,
  onChange,
}: {
  kind: LabelKind;
  isLocked: boolean;
  onChange: (kind: LabelKind) => void;
}) => {
  const { plantId = null } = usePopIdentity();
  const split = useSplitMaterialLots(plantId, 'UNPRINTED', 'week');
  const bundle = useGoodsIssueBundles(plantId, 'UNPRINTED', 'week');
  const counts = { split: split.data?.unprintedCount, bundle: bundle.data?.unprintedCount };

  return (
    <PuSeg
      label={t.kinds.label}
      value={kind}
      options={(['split', 'bundle'] as const).map((each) => ({
        value: each,
        disabled: isLocked,
        label: (
          <>
            {t.kinds[each]}
            <PuCount>{counts[each] ?? '?'}</PuCount>
          </>
        ),
      }))}
      onChange={onChange}
    />
  );
};

export const TouchGoodsIssueLabel = () => {
  const [kind, setKind] = useState<LabelKind>('split');
  const kindSwitch = (isLocked: boolean) => (
    <LabelKindSwitch kind={kind} isLocked={isLocked} onChange={setKind} />
  );

  return kind === 'split' ? (
    <SplitLotLabels kindSwitch={kindSwitch} />
  ) : (
    <BundleLabels kindSwitch={kindSwitch} />
  );
};
