const DESIGN_WIDTH = 1024;
const DESIGN_HEIGHT = 768;

const MIN_SCALE = 0.6;

const MAX_SCALE = 1.25;

export const fitScale = (width: number, height: number): number => {
  if (width <= 0 || height <= 0) return 1;

  const scale = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);

  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
};

export const applyPopFit = (): (() => void) => {
  if (typeof window === 'undefined') return () => undefined;

  const root = document.documentElement;

  const apply = (): void => {
    const scale = fitScale(window.innerWidth, window.innerHeight);

    root.style.zoom = scale === 1 ? '' : String(scale);
    root.style.setProperty('--pop-unzoom', String(1 / scale));
    root.style.setProperty('--pop-vw', `${String(window.innerWidth / scale)}px`);
    root.style.setProperty('--pop-vh', `${String(window.innerHeight / scale)}px`);
  };

  apply();
  window.addEventListener('resize', apply);

  return () => {
    window.removeEventListener('resize', apply);
    root.style.zoom = '';
    root.style.removeProperty('--pop-unzoom');
    root.style.removeProperty('--pop-vw');
    root.style.removeProperty('--pop-vh');
  };
};
