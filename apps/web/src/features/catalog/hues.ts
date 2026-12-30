/** The signal colours, in the order domains take them. */
export const HUES = ['blue', 'green', 'pink', 'amber', 'orange', 'cyan', 'violet', 'rose', 'lime', 'teal'] as const;
export type Hue = (typeof HUES)[number];

/**
 * A domain's colour is its position in the catalog, so a new domain gets a
 * colour without anyone choosing one, and nothing here names a subject.
 */
export const hueAt = (index: number): Hue => HUES[index % HUES.length] as Hue;

/** Two or three characters that stand in for a subject's icon: "Java" → "Ja", "Data Structures & Algorithms" → "DSA". */
export function monogram(title: string): string {
  const words = title.split(/[^A-Za-z0-9+#.]+/).filter((w) => w && !/^(and|of|the|for|to|in|with|vs|\+)$/i.test(w));
  if (words.length === 0) return '?';
  if (words.length === 1) {
    const w = words[0] as string;
    if (w.length <= 3) return w;
    // CamelCase names read best as their capitals: "JavaScript" → "JS".
    const caps = w.replace(/[^A-Z0-9]/g, '');
    return caps.length >= 2 ? caps.slice(0, 3) : w.slice(0, 2);
  }
  return words
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}
