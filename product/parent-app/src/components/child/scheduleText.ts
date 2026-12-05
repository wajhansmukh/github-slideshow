import type { Schedule } from '../../api';
import { isOvernight, ScheduleIssue } from '../../domain/schedule';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';

/**
 * Wrap text that must read left-to-right (time ranges, codes, domains) in a
 * Unicode LTR isolate so Arabic bidi reordering cannot flip "21:00–06:30".
 */
export const ltr = (text: string) => `\u2066${text}\u2069`;

/** Localized one-line description of a schedule, e.g. "Mon, Tue · 21:00–06:30 (overnight)". */
export function useDescribeSchedule() {
  const { t } = useI18n();
  return (s: Schedule) => {
    const days =
      s.days.length === 7
        ? t('day.everyDay')
        : [...s.days]
            .sort()
            .map((d) => t(`day.short.${d}` as MessageKey))
            .join(t('day.listSep'));
    return t(isOvernight(s) ? 'sch.describeOvernight' : 'sch.describe', { days, range: ltr(`${s.start}–${s.end}`) });
  };
}

export function useIssueText() {
  const { t } = useI18n();
  return (i: ScheduleIssue) => t(`schedule.issue.${i.code}` as MessageKey, i.params);
}
