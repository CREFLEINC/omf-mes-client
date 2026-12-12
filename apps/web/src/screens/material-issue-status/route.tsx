import { useSession } from '../../patterns/session';
import { MaterialIssueStatusScreen } from './screen';

const CREATE_SCREEN_CODE = 'W-02-10';

const RELEASE_TOGGLE_SCREEN_CODE = 'W-02-12';

export const MaterialIssueRoute = () => {
  const { session } = useSession();
  const canCreate =
    session?.permissions === undefined || session.permissions.includes(CREATE_SCREEN_CODE);

  const canToggleRelease =
    session?.permissions === undefined || session.permissions.includes(RELEASE_TOGGLE_SCREEN_CODE);

  return <MaterialIssueStatusScreen canCreate={canCreate} canToggleRelease={canToggleRelease} />;
};
