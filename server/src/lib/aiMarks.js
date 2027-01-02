/**
 * Makes AI-added material visibly different from what is in the document.
 * The AI wraps additions in [[AI]] ... [[/AI]]. Here they become a labelled quote
 * block, so the label is part of the saved Markdown. Code that cannot be found in
 * the source is labelled even if the AI forgot to mark it.
 */
export const AI_LABEL = 'Added by AI – not directly present in the slides';
export const UNTESTED = 'AI-written code: it has not been compiled or run.';

const OPEN = /^\s*(?:\*\*)?\[\[AI\]\](?:\*\*)?\s*$/i;
const CLOSE = /^\s*(?:\*\*)?\[\[\/AI\]\](?:\*\*)?\s*$/i;
const FENCE = /^(\s*)(`{3,}|~{3,})/;

const squash = (line) => line.replace(/\s+/g, '');

/** True when most lines of a code block also appear in the source material. */
function fromSource(codeLines, source) {
  const lines = codeLines.map(squash).filter((l) => l.length > 3);
  if (!lines.length) return true;
  return lines.filter((l) => source.includes(l)).length / lines.length >= 0.7;
}

const quote = (lines) => [`> **${AI_LABEL}**`, '>', ...lines.map((l) => (l ? `> ${l}` : '>'))];

/** Splits into [{ code: false, line }] and [{ code: true, lines }] tokens. */
function tokens(markdown) {
  const out = [];
  let open = null;
  for (const line of markdown.split('\n')) {
    if (open) {
      open.lines.push(line);
      const end = line.trim();
      if (end.startsWith(open.mark) && [...end].every((c) => c === open.mark[0])) open = null;
      continue;
    }
    const fence = line.match(FENCE);
    if (fence) {
      open = { code: true, mark: fence[2], indent: fence[1].length, lines: [line] };
      out.push(open);
    } else out.push({ code: false, line });
  }
  return out;
}

const closed = (block) => block.lines.length > 1 && block.lines.at(-1).trim().startsWith(block.mark);

/** Removes the block's own indentation so it can be quoted. */
const outdent = ({ lines, indent }) => lines.map((l) => l.slice(Math.min(indent, l.length - l.trimStart().length)));

export function labelAdditions(markdown, sourceText) {
  const source = squash(String(sourceText));
  const out = [];
  let added = null; // lines of the open AI block

  const flush = () => {
    if (added?.some((l) => l.trim())) {
      while (!added[0].trim()) added.shift();
      while (!added.at(-1).trim()) added.pop();
      out.push('', ...quote(added), '');
    }
    added = null;
  };

  for (const token of tokens(String(markdown))) {
    if (token.code) {
      const body = token.lines.slice(1, closed(token) ? -1 : undefined);
      const block = outdent(token);
      if (!closed(token)) block.push(token.mark); // never let an open fence swallow the rest
      if (added) added.push(...block, '', `_${UNTESTED}_`);
      else if (fromSource(body, source)) out.push(...token.lines, ...(closed(token) ? [] : [token.mark]));
      else out.push('', ...quote([...block, '', `_${UNTESTED}_`]), '');
    } else if (OPEN.test(token.line)) {
      added ??= [];
    } else if (CLOSE.test(token.line)) {
      flush();
    } else {
      // A new topic ends a block the AI forgot to close.
      if (added && /^## /.test(token.line)) flush();
      (added ?? out).push(token.line);
    }
  }
  flush();
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
