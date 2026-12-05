import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, space } from '../ui/theme';
import { tNow } from '../i18n';

type Kind = 'info' | 'error';
interface Toast {
  id: number;
  message: string;
  kind: Kind;
}

let listeners: Array<(t: Toast) => void> = [];
let seq = 0;

/** Fire-and-forget notification usable outside React (e.g. mutation callbacks). */
export function notify(message: string, kind: Kind = 'info') {
  const t = { id: ++seq, message, kind };
  listeners.forEach((l) => l(t));
}

export function ToastHost() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    const l = (t: Toast) => {
      setToasts((cur) => [...cur.slice(-2), t]);
      setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== t.id)), 5000);
    };
    listeners.push(l);
    return () => {
      listeners = listeners.filter((x) => x !== l);
    };
  }, []);
  if (toasts.length === 0) return null;
  return (
    <View style={styles.host} pointerEvents="box-none">
      {toasts.map((t) => (
        <Pressable
          key={t.id}
          onPress={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          accessibilityHint={tNow('common.tapToDismiss')}
          style={[styles.toast, t.kind === 'error' ? styles.error : styles.info]}
        >
          <Text style={styles.text}>{t.message}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space.md, right: space.md, bottom: space.xl, gap: space.sm, alignItems: 'center' },
  toast: { paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: 10, maxWidth: 560, width: '100%' },
  info: { backgroundColor: colors.text },
  error: { backgroundColor: colors.danger },
  text: { color: '#FFFFFF', fontSize: 15 },
});
