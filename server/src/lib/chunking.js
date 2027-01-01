/**
 * Splits note text into ordered parts for the AI. Every line of the note ends up
 * in exactly one part, so nothing is silently dropped.
 */
export const CHUNK_CHARS = 8000;

const MARKER = /^(Slide|Page) (\d+)$/;

/** Groups lines under the "Slide N" / "Page N" / markdown heading that starts them. */
function toSections(text) {
  const sections = [];
  let inFence = false;
  for (const line of text.split('\n')) {
    if (MARKER.test(line)) inFence = false; // A new slide or page ends any unclosed fence.
    if (line.startsWith('```')) inFence = !inFence;
    const starts = !inFence && (MARKER.test(line) || /^#{1,6} /.test(line));
    if (starts || sections.length === 0) sections.push({ marker: MARKER.test(line) ? line : null, lines: [] });
    sections.at(-1).lines.push(line);
  }
  return sections.map((s) => ({ marker: s.marker, text: s.lines.join('\n').trim() })).filter((s) => s.text);
}

/** Cuts one oversized piece at paragraph, line or word boundaries. */
function splitLong(text, maxChars) {
  const pieces = [];
  let rest = text;
  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars);
    let cut = window.lastIndexOf('\n\n');
    if (cut < maxChars / 2) cut = window.lastIndexOf('\n');
    if (cut < maxChars / 2) cut = window.lastIndexOf(' ');
    if (cut < maxChars / 2) cut = maxChars;
    pieces.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).replace(/^\n+/, '');
  }
  if (rest.trim()) pieces.push(rest);
  return pieces;
}

const rangeLabel = (markers) => {
  if (!markers.length) return '';
  const [, kind, first] = markers[0].match(MARKER);
  const last = markers.at(-1).match(MARKER)[2];
  return first === last ? `${kind} ${first}` : `${kind}s ${first}–${last}`;
};

/** Returns [{ text, label, references: [{ kind, number }] }] in document order. */
export function chunkText(text, maxChars = CHUNK_CHARS) {
  const pieces = toSections(String(text)).flatMap((section) =>
    splitLong(section.text, maxChars - 40).map((piece, i) => ({
      marker: section.marker,
      // A continued slide or page keeps its number.
      text: i > 0 && section.marker ? `${section.marker} (continued)\n${piece}` : piece,
    }))
  );

  const groups = [];
  let size = 0;
  for (const piece of pieces) {
    if (!groups.length || size + piece.text.length + 2 > maxChars) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1).push(piece);
    size += piece.text.length + 2;
  }

  return groups.map((group) => {
    const markers = [...new Set(group.map((p) => p.marker).filter(Boolean))];
    return {
      text: group.map((p) => p.text).join('\n\n'),
      label: rangeLabel(markers),
      // Only slides/pages with real content are expected to appear in the notes.
      references: markers
        .filter((m) => group.some((p) => p.marker === m && p.text.length - m.length > 40))
        .map((m) => {
          const [, kind, number] = m.match(MARKER);
          return { kind, number: Number(number) };
        }),
    };
  });
}

/** Which expected slides/pages are never mentioned in the generated notes? */
export function missingReferences(notes, references) {
  const seen = new Set();
  const mentions = /\b(slide|page)s?\s+(\d+(?:\s*(?:[-–—,&]|to|and)\s*\d+)*)/gi;
  for (const [, kind, list] of notes.matchAll(mentions)) {
    for (const [, from, to] of list.matchAll(/(\d+)(?:\s*(?:[-–—]|to)\s*(\d+))?/g)) {
      const end = Math.min(Number(to ?? from), Number(from) + 500);
      for (let n = Number(from); n <= end; n++) seen.add(`${kind.toLowerCase()} ${n}`);
    }
  }
  return references
    .filter((r) => !seen.has(`${r.kind.toLowerCase()} ${r.number}`))
    .map((r) => `${r.kind} ${r.number}`);
}
