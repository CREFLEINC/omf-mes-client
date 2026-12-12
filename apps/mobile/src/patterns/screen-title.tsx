import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface ScreenTitle {
  text: string;
  compact: boolean;
}

interface ScreenTitleOptions {
  compact?: boolean;
}

interface ScreenTitleStore {
  title: ScreenTitle | null;
  setTitle: (title: ScreenTitle | null) => void;
}

const ScreenTitleContext = createContext<ScreenTitleStore | null>(null);

export const ScreenTitleProvider = ({ children }: { children: ReactNode }) => {
  const [title, setTitle] = useState<ScreenTitle | null>(null);

  return (
    <ScreenTitleContext.Provider value={{ title, setTitle }}>
      {children}
    </ScreenTitleContext.Provider>
  );
};

export const useCurrentScreenTitle = (): string | null =>
  useContext(ScreenTitleContext)?.title?.text ?? null;

export const useCompactTopbar = (): boolean =>
  useContext(ScreenTitleContext)?.title?.compact ?? false;

export const useScreenTitle = (
  title: string,
  { compact = false }: ScreenTitleOptions = {},
): void => {
  const store = useContext(ScreenTitleContext);
  const setTitle = store?.setTitle;

  useEffect(() => {
    if (setTitle === undefined) {
      return;
    }

    setTitle({ text: title, compact });
    return () => {
      setTitle(null);
    };
  }, [setTitle, title, compact]);
};
