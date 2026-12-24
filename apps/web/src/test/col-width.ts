const FITTED = /calc\((?:var\(--col-w-\d+, )?(\d+(?:\.\d+)?px)\)? \* var\(--col-fit/;
const ABSORBER = /^var\(--col-w-\d+, auto\)$/;

export const declaredColWidth = (rendered: string): string =>
  ABSORBER.test(rendered) ? '' : (FITTED.exec(rendered)?.[1] ?? rendered);
