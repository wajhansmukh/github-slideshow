/**
 * Colours chosen for WCAG AA contrast on white / light surfaces:
 * text #111827 (16:1), muted #4B5563 (7.5:1), primary #1D4ED8 (6.7:1 white-on-primary),
 * danger #B91C1C (6.5:1), success #047857 (5.5:1), warning text #92400E (7:1).
 */
export const colors = {
  bg: '#F3F4F6',
  surface: '#FFFFFF',
  border: '#D1D5DB',
  text: '#111827',
  muted: '#4B5563',
  primary: '#1D4ED8',
  primarySoft: '#DBEAFE',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  success: '#047857',
  successSoft: '#D1FAE5',
  warning: '#92400E',
  warningSoft: '#FEF3C7',
};

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { sm: 6, md: 10, lg: 16 };
/** Minimum touch target (WCAG 2.5.8 / platform guidelines). */
export const MIN_TOUCH = 44;
