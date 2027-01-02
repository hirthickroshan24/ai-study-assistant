/** Splits a note into its original slides or pages, text unchanged. */
export function sourceSections(content) {
  const sections = [];
  for (const line of String(content).split('\n')) {
    if (/^(Slide|Page) \d+$/.test(line)) sections.push({ title: line, lines: [] });
    else {
      if (!sections.length) sections.push({ title: '', lines: [] });
      sections.at(-1).lines.push(line);
    }
  }
  return sections
    .map((s) => ({ title: s.title, text: s.lines.join('\n').replace(/^\n+|\s+$/g, '') }))
    .filter((s) => s.title || s.text);
}

/** [1,2,3,7] -> "1–3, 7" */
export function ranges(numbers) {
  const out = [];
  for (const n of numbers) {
    const last = out.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');
}
