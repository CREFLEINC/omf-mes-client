
export type PopTouchGrade = 'normal' | 'primary' | 'critical' | 'destructive';

export const popTouchClass = (grade: PopTouchGrade): string => `pop-touch pop-touch-${grade}`;
