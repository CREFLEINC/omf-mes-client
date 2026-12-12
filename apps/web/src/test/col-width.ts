const FITTED = /calc\((\d+(?:\.\d+)?px) \* var\(--col-fit/;

export const declaredColWidth = (rendered: string): string =>
  FITTED.exec(rendered)?.[1] ?? rendered;
