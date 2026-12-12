import type userEvent from '@testing-library/user-event';

type User = ReturnType<typeof userEvent.setup>;

const MAX_MONTH_STEPS = 36;

const calendarOf = (trigger: HTMLElement): HTMLElement => {
  const popupId = trigger.getAttribute('aria-controls');
  const popup = popupId === null ? null : trigger.ownerDocument.getElementById(popupId);

  if (popup === null || popup.getAttribute('role') !== 'dialog') {
    throw new Error('달력이 열려 있지 않다');
  }

  return popup;
};

const cellOf = (calendar: HTMLElement, date: string): HTMLElement | null =>
  calendar.querySelector<HTMLElement>(`td[data-date="${date}"]`);

const enabledCellOf = (calendar: HTMLElement, date: string): HTMLElement => {
  const cell = cellOf(calendar, date);

  if (cell === null) throw new Error(`${date} 셀을 찾지 못했다`);
  if (cell.getAttribute('aria-disabled') === 'true') {
    throw new Error(`${date}는 고를 수 없는 날이다`);
  }

  return cell;
};

const visibleDateOf = (calendar: HTMLElement): string => {
  const anyCell = calendar.querySelector<HTMLElement>('td[data-date]');
  const visible = anyCell?.getAttribute('data-date') ?? null;

  if (visible === null) throw new Error('달력에 날짜 셀이 없다');

  return visible;
};

const goToMonthOf = async (user: User, calendar: HTMLElement, date: string): Promise<void> => {
  for (let step = 0; step < MAX_MONTH_STEPS; step += 1) {
    if (cellOf(calendar, date) !== null) return;

    const isForward = date > visibleDateOf(calendar);
    const nav = calendar.querySelector<HTMLButtonElement>(
      `button[aria-label="${isForward ? '다음 달' : '이전 달'}"]`,
    );

    if (nav === null || nav.disabled) {
      throw new Error(`달력을 ${date}까지 넘길 수 없다`);
    }

    await user.click(nav);
  }

  throw new Error(`${MAX_MONTH_STEPS}달을 넘겨도 ${date}에 닿지 못했다`);
};

export const pickDate = async (user: User, trigger: HTMLElement, date: string): Promise<void> => {
  await user.click(trigger);

  const calendar = calendarOf(trigger);
  await goToMonthOf(user, calendar, date);

  await user.click(enabledCellOf(calendar, date));
};

export const pickRange = async (
  user: User,
  trigger: HTMLElement,
  from: string,
  to: string,
): Promise<void> => {
  await user.click(trigger);

  const calendar = calendarOf(trigger);

  await goToMonthOf(user, calendar, from);
  await user.click(enabledCellOf(calendar, from));

  await goToMonthOf(user, calendar, to);
  await user.click(enabledCellOf(calendar, to));
};

export const pickDateRange = async (
  user: User,
  start: HTMLElement,
  end: HTMLElement,
  from: string,
  to: string,
): Promise<void> => {
  await user.click(start);

  const calendar = calendarOf(start);
  await goToMonthOf(user, calendar, from);
  const cell = cellOf(calendar, from);

  if (cell !== null && cell.getAttribute('aria-disabled') !== 'true') {
    await user.click(cell);
    await pickDate(user, end, to);
    return;
  }

  await user.keyboard('{Escape}');
  await pickDate(user, end, to);
  await pickDate(user, start, from);
};
