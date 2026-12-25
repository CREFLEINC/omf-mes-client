import {
  POP_SCREEN_GROUPS,
  POP_WORK_ENTRY_PATH,
  type PopScreen,
} from '../../patterns/pop-screen-catalog';

export const firstScreenOf = (screens: readonly PopScreen[]): PopScreen | null =>
  screens.find((screen) => screen.path === POP_WORK_ENTRY_PATH) ??
  POP_SCREEN_GROUPS.flatMap(({ key }) => screens.filter((screen) => screen.group === key)).find(
    (screen) => screen.workFlow === undefined,
  ) ??
  null;
