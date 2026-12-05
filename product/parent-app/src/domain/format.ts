/** Pairing-code formatting (language-neutral; UI text lives in src/i18n). */
/** Spell a pairing code for screen readers: "A B 3 K, 9 Q R T". */
export function spellCode(code: string): string {
  const chars = code.split('');
  return `${chars.slice(0, 4).join(' ')}, ${chars.slice(4).join(' ')}`;
}

export function formatCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}
