import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

import { useAccessiblePopScreens } from '../../patterns/pop-access';
import { usePopIdentity } from '../../patterns/pop-identity';
import { LABEL_HUB_PATHS, SCAN_ISSUE_SEARCH } from '../../patterns/pop-label-hub';
import { PcChoices } from '../../patterns/pop-pc';
import { popTabCountKeys, usePopTabCounts } from '../../patterns/pop-work-counts';

const t = messages.popLabelPrint;

export type LabelHubView = 'material' | 'labels' | 'scan' | 'location' | 'tool' | 'history';

const VIEW_PATHS: readonly { view: LabelHubView; paths: readonly string[]; search?: string }[] = [
  { view: 'material', paths: [LABEL_HUB_PATHS.material] },
  { view: 'labels', paths: [LABEL_HUB_PATHS.issue, LABEL_HUB_PATHS.direct] },
  { view: 'scan', paths: [LABEL_HUB_PATHS.issue], search: SCAN_ISSUE_SEARCH },
  { view: 'location', paths: [LABEL_HUB_PATHS.location] },
  { view: 'tool', paths: [LABEL_HUB_PATHS.tool] },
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
  const { state, screens } = useAccessiblePopScreens();
  const { workerNo, plantId = null, warehouseId = null } = usePopIdentity();
  const counts = usePopTabCounts(
    workerNo !== null && state === 'ready',
    plantId,
    screens.map((screen) => screen.path),
    { isOn: true, warehouseId },
    false,
  );
  const wasLocked = useRef(isLocked);

  useEffect(() => {
    if (wasLocked.current && !isLocked) {
      void queryClient.invalidateQueries({ queryKey: popTabCountKeys.all });
    }
    wasLocked.current = isLocked;
  }, [isLocked, queryClient]);

  const options = VIEW_PATHS.flatMap(({ view, paths, search = '' }) => {
    if (view === 'scan' && warehouseId === null) return [];

    const path = paths.find((each) => screens.some((screen) => screen.path === each));

    if (path === undefined) return [];

    const workCount =
      view === 'scan' ? 0 : paths.reduce((sum, each) => sum + (counts[each] ?? 0), 0);

    return [{ value: view, text: t.views[view], path: `${path}${search}`, workCount }];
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
