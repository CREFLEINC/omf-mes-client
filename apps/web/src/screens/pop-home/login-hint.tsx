import { messages } from '@omf-mes/i18n';

import { PuChip } from '../../patterns/pop-uniform';

export const LoginHint = () => {
  const [before = '', after = ''] = messages.popChrome.home.greetingLoginHint.split('{login}');
  return (
    <>
      {before}
      <PuChip>{messages.popChrome.login}</PuChip>
      {after}
    </>
  );
};
