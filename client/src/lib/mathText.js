/**
 * Prepares Markdown for maths rendering, at display time only: saved notes are
 * never rewritten. Handles \( \), \[ \], maths in backticks and bare commands such
 * as \frac{a}{b} or \pmod{m}. Code blocks are left exactly as they are.
 */
const COMMAND = /\\(?:d?frac|pmod|bmod|sqrt|equiv|sum|prod|int|times|cdot|div|leq?|geq?|neq|pm|approx|binom)(?![a-zA-Z])/;
const LATEX_ONLY = /\\(?:(?:d?frac|sqrt|pmod|binom)\s*\{|(?:equiv|bmod|sum_|prod_|int_))/;

// One piece of a formula: a command with its {groups}, a number, a single letter or an operator.
const GROUP = String.raw`\{(?:[^{}\n]|\{(?:[^{}\n]|\{[^{}\n]*\})*\})*\}`;
const SCRIPT = String.raw`(?:[_^](?:${GROUP}|\\[a-zA-Z]+|[a-zA-Z0-9]))`;
const ATOM = String.raw`(?:\\[a-zA-Z]+(?:\s?(?:${GROUP}|\[[^\]\n]*\]))*|\\[{}|,;:! ]|\d+(?:\.\d+)?|(?<![a-zA-Z])[a-zA-Z](?![a-zA-Z])|[-+*/=<>()|!,]|${GROUP})${SCRIPT}*`;
const RUN = new RegExp(`${ATOM}(?:[ \\t]*${ATOM})*`, 'g');

// Things that are already maths or code and must not be touched again.
const PROTECTED = /(`+)(?:(?!\1)[^\n])+?\1|\$\$(?:\\.|[^$\\])+?\$\$|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\)|(?<![\\$])\$(?![\s$])(?:\\.|[^$\\\n])+?(?<![\s\\])\$(?!\d)/g;

function wrapBare(text) {
  return text
    .split('\n')
    .map((line) =>
      COMMAND.test(line)
        ? line.replace(RUN, (run) => {
            if (!COMMAND.test(run)) return run;
            let lead = '';
            let body = run;
            // "a \frac..." is the article "a" followed by a formula.
            const article = body.match(/^((?:[aA]|I|,)\s+)(?=\\(?:d?frac|sqrt|binom))/);
            if (article) [lead, body] = [article[1], body.slice(article[1].length)];
            let tail = body.match(/[\s,(|=]*$/)[0];
            body = body.slice(0, body.length - tail.length);
            // Keep brackets that belong to the sentence outside the formula.
            const count = (c) => body.split(c).length - 1;
            while (body.startsWith('(') && count('(') > count(')')) [lead, body] = [`${lead}(`, body.slice(1).trimStart()];
            while (body.endsWith(')') && count(')') > count('(')) [body, tail] = [body.slice(0, -1).trimEnd(), `)${tail}`];
            return `${lead}$${body}$${tail}`;
          })
        : line
    )
    .join('\n');
}

const escapeDollars = (text) => text.replace(/(?<!\\)\$/g, '\\$');

function protectedPiece(piece) {
  if (piece.startsWith('`')) {
    const inner = piece.replace(/^`+|`+$/g, '').trim();
    // Maths written as inline code. Anything that looks like program code stays code.
    if (LATEX_ONLY.test(inner) && !/[;"']/.test(inner)) return `$${inner.replace(/^\$+|\$+$/g, '')}$`;
    return piece;
  }
  if (piece.startsWith('\\[')) return `$$${piece.slice(2, -2)}$$`;
  if (piece.startsWith('\\(')) return `$${piece.slice(2, -2).trim()}$`;
  return piece;
}

function convert(text) {
  let out = '';
  let from = 0;
  const plain = (end) => {
    // Dollars that are not part of a formula are money or code symbols.
    const chunk = text.slice(from, end);
    out += wrapBare(escapeDollars(chunk)).replace(/(?<!\\)\\\$(?=\\[a-zA-Z])/g, '$');
  };
  for (const match of text.matchAll(PROTECTED)) {
    plain(match.index);
    out += protectedPiece(match[0]);
    from = match.index + match[0].length;
  }
  plain(text.length);
  // A $$formula$$ alone on its line is shown as a centred block.
  return out.replace(/^((?:> ?)*[ \t]*)\$\$([^\n$]+)\$\$[ \t]*$/gm, (_, prefix, body) =>
    [`${prefix}$$`, `${prefix}${body.trim()}`, `${prefix}$$`].join('\n')
  );
}

export function prepareMath(markdown) {
  const out = [];
  let text = [];
  let fence = null;
  const flush = () => {
    if (text.length) out.push(convert(text.join('\n')));
    text = [];
  };
  for (const line of String(markdown).split('\n')) {
    const mark = line.match(/^(?:> ?)*\s*(`{3,}|~{3,})/)?.[1];
    if (fence) {
      out.push(line);
      if (mark?.startsWith(fence)) fence = null;
    } else if (mark) {
      flush();
      out.push(line);
      fence = mark;
    } else text.push(line);
  }
  flush();
  return out.join('\n');
}
