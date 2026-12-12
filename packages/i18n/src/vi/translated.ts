export type Translated<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends string
    ? string
    : { [K in keyof T]: Translated<T[K]> };
