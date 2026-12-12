export const isServerBaselineBuild = (): boolean => import.meta.env.MODE === 'production';
