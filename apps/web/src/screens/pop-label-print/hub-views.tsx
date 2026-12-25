import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

import { useAccessiblePopScreens } from '../../patterns/pop-access';
import { usePopIdentity } from '../../patterns/pop-identity';
import { LABEL_HUB_PATHS } from '../../patterns/pop-label-hub';
import { PcChoices } from '../../patterns/pop-pc';
import { popTabCountKeys, usePopTabCounts } from '../../patterns/pop-work-counts';

const t = messages.popLabelPrint;

export type LabelHubView = 'material' | 'labels' | 'location' | 'history';

const VIEW_PATHS: readonly { view: LabelHubView; paths: readonly string[] }[] = [
  { view: 'material', paths: [LABEL_HUB_PATHS.material] },
  { view: 'labels', paths: [LABEL_HUB_PATHS.issue, LABEL_HUB_PATHS.direct] },
  { view: 'location', paths: [LABEL_HUB_PATHS.location] },
  { view: 'history', paths: [LABEL_HUB_PATHS.history] },
];

export const LabelHubViews = ({
  current,
  isLocked,
}: {
  current: LabelHubView;
  isLocked: boolean;
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { screens, state } = useAccessiblePopScreens();
  const { workerNo, plantId = null, warehouseId = null } = usePopIdentity();
  const counts = usePopTabCounts(
    workerNo !== null && state === 'ready',
    plantId,
    screens.map((screen) => screen.path),
    { isOn: true, warehouseId },
  );
  const wasLocked = useRef(isLocked);

  useEffect(() => {
    if (wasLocked.current && !isLocked) {
      void queryClient.invalidateQueries({ queryKey: popTabCountKeys.all });
    }
    wasLocked.current = isLocked;
  }, [isLocked, queryClient]);

  const options = VIEW_PATHS.flatMap(({ view, paths }) => {
    const path = paths.find((each) => screens.some((screen) => screen.path === each));

    const count = paths.reduce((sum, each) => sum + (counts[each] ?? 0), 0);

    return path === undefined ? [] : [{ value: view, text: t.viewOf(t.views[view], count), path }];
  });

  if (options.length < 2) return null;

  return (
    <div className="psi-cell">
      {t.view}
      <PcChoices
        label={t.view}
        value={current}
        options={options}
        isLocked={isLocked}
        onChange={(next) => {
          const path = options.find((each) => each.value === next)?.path;

          if (path !== undefined) void navigate(path);
        }}
      />
    </div>
  );
};
