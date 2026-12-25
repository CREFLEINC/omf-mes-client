import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopNavigation } from '../../patterns/pop-screen-nav';
import { PuEmpty } from '../../patterns/pop-uniform';
import { firstScreenOf } from './first-screen';
import { LoginHint } from './login-hint';

const t = messages.popChrome.home;

export const PcEntry = (): ReactNode => {
  const { workerNo } = usePopIdentity();
  const { access } = usePopNavigation();
  const first = firstScreenOf(access.screens);

  if (workerNo !== null && first !== null) return <Navigate to={first.path} replace />;

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      {workerNo === null ? <PuEmpty title={t.greetingAnonymous} hint={<LoginHint />} /> : null}
    </main>
  );
};
