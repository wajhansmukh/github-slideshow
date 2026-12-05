import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { colors, MIN_TOUCH, radius, space } from './theme';
import { useI18n } from '../i18n';

/** Scrollable page with a max width so the web dashboard stays readable. */
export function Screen({ children, scroll = true }: { children: React.ReactNode; scroll?: boolean }) {
  const inner = <View style={styles.page}>{children}</View>;
  if (!scroll) return <View style={styles.screen}>{inner}</View>;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 96 }} keyboardShouldPersistTaps="handled">
      {inner}
    </ScrollView>
  );
}

/** Base writing direction from the app language, so Arabic paragraphs that start with a Latin word stay RTL. */
function useDir() {
  const { isRTL } = useI18n();
  return { writingDirection: isRTL ? ('rtl' as const) : ('ltr' as const) };
}

export function H1({ children }: { children: React.ReactNode }) {
  const dir = useDir();
  return (
    <Text style={[styles.h1, dir]} accessibilityRole="header">
      {children}
    </Text>
  );
}
export function H2({ children }: { children: React.ReactNode }) {
  const dir = useDir();
  return (
    <Text style={[styles.h2, dir]} accessibilityRole="header">
      {children}
    </Text>
  );
}
export function Body({ children, muted, style }: { children: React.ReactNode; muted?: boolean; style?: any }) {
  const dir = useDir();
  return <Text style={[styles.body, dir, muted && { color: colors.muted }, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  accessibilityHint,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  accessibilityLabel?: string;
  style?: ViewStyle;
}) {
  const v = buttonVariants[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: v.bg, borderColor: v.border },
        (disabled || loading) && { opacity: 0.55 },
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : <Text style={[styles.buttonText, { color: v.fg }]}>{label}</Text>}
    </Pressable>
  );
}
const buttonVariants: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: '#FFFFFF', border: colors.primary },
  secondary: { bg: colors.surface, fg: colors.primary, border: colors.primary },
  danger: { bg: colors.danger, fg: '#FFFFFF', border: colors.danger },
  ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
};

export function Field({ label, error, hint, style, ...props }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const dir = useDir();
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={[styles.label, dir]} nativeID={`lbl-${label}`}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={colors.muted}
        {...props}
        style={[styles.input, error ? { borderColor: colors.danger } : null, style]}
      />
      {hint && !error ? <Text style={[styles.hint, dir]}>{hint}</Text> : null}
      {error ? (
        <Text style={[styles.error, dir]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** A labelled switch. The whole row is the touch target and is announced as a switch. */
export function ToggleRow({
  label,
  description,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const dir = useDir();
  return (
    <Pressable
      onPress={() => !disabled && onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      style={styles.toggleRow}
    >
      <View style={{ flex: 1, paddingEnd: space.md }}>
        <Text style={[styles.body, dir]}>{label}</Text>
        {description ? <Text style={[styles.hint, dir]}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: '#9CA3AF' }}
        thumbColor="#FFFFFF"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
    </Pressable>
  );
}

/** Segmented single-choice control (used for tabs, actions, age bands). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected, checked: selected }}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text style={[styles.segmentText, selected && { color: '#FFFFFF' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  role = 'checkbox',
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  role?: 'checkbox' | 'radio';
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: selected, selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone = 'neutral', accessibilityLabel }: { label: string; tone?: 'neutral' | 'danger' | 'success' | 'warning' | 'info'; accessibilityLabel?: string }) {
  const t = badgeTones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]} accessibilityLabel={accessibilityLabel ?? label} accessible>
      <Text style={[styles.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}
const badgeTones = {
  neutral: { bg: '#E5E7EB', fg: colors.text },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  info: { bg: colors.primarySoft, fg: colors.primary },
};

/** Horizontal progress bar with a text equivalent for screen readers. */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const over = max > 0 && value >= max;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now: Math.min(value, max) }}
      style={styles.meterTrack}
    >
      <View style={[styles.meterFill, { width: `${pct * 100}%`, backgroundColor: over ? colors.danger : colors.primary }]} />
    </View>
  );
}

export function Row({
  children,
  style,
  accessibilityRole,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  accessibilityRole?: 'radiogroup';
  accessibilityLabel?: string;
}) {
  return (
    <View
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      style={[{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm }, style]}
    >
      {children}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  label = label ?? t('common.loading');
  return (
    <View style={{ padding: space.lg, alignItems: 'center' }} accessibilityLabel={label}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <Card style={{ backgroundColor: colors.dangerSoft, borderColor: colors.danger }}>
      <Text style={[styles.body, { color: colors.danger }]} accessibilityRole="alert">
        {(error as Error)?.message ?? t('common.somethingWrong')}
      </Text>
      {onRetry ? <Button label={t('common.tryAgain')} variant="secondary" onPress={onRetry} style={{ marginTop: space.sm }} /> : null}
    </Card>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { width: '100%', maxWidth: 960, alignSelf: 'center', padding: space.md, gap: space.md },
  h1: { fontSize: 26, fontWeight: '700', color: colors.text },
  h2: { fontSize: 19, fontWeight: '700', color: colors.text, marginBottom: space.sm },
  body: { fontSize: 16, color: colors.text, lineHeight: 22 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.sm,
  },
  button: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  label: { fontSize: 15, fontWeight: '600', color: colors.text, marginBottom: space.xs },
  input: {
    minHeight: MIN_TOUCH,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  hint: { fontSize: 14, color: colors.muted, marginTop: 2 },
  error: { fontSize: 14, color: colors.danger, marginTop: space.xs },
  toggleRow: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH, paddingVertical: space.xs },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  segment: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: space.md,
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  segmentSelected: { backgroundColor: colors.primary },
  segmentText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  chip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: space.md,
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, color: colors.text },
  badge: { borderRadius: 999, paddingHorizontal: space.sm, paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontSize: 13, fontWeight: '700' },
  meterTrack: { height: 12, borderRadius: 6, backgroundColor: '#E5E7EB', overflow: 'hidden' },
  meterFill: { height: 12, borderRadius: 6 },
});

/** Checkbox row with the whole row as touch target. */
export function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  const dir = useDir();
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: MIN_TOUCH, paddingVertical: space.xs }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          marginTop: 1,
          borderRadius: 4,
          borderWidth: 2,
          borderColor: checked ? colors.primary : colors.muted,
          backgroundColor: checked ? colors.primary : colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15, lineHeight: 18 }}>✓</Text> : null}
      </View>
      <Text style={[styles.body, dir, { flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}
