import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import { rehypePlugins, remarkPlugins } from '../src/lib/markdownPlugins.js';
import { prepareMath } from '../src/lib/mathText.js';
import { ranges, sourceSections } from '../src/lib/sourceSections.js';

const render = (md) =>
  renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins, rehypePlugins }, prepareMath(md)));
/** What the reader sees: KaTeX keeps the LaTeX source in a hidden annotation. */
const visible = (html) => html.replace(/<annotation[^]*?<\/annotation>/g, '').replace(/<[^>]+>/g, ' ');

for (const [name, input] of [
  ['dollar maths', 'The value $\\frac{a}{b}$ and $x \\pmod{m}$.'],
  ['bare commands', 'Then a \\equiv b \\pmod{m} holds, and the ratio is \\frac{a+1}{b^2}.'],
  ['bracket delimiters', 'Inline \\(\\frac{1}{2}\\) and\n\n\\[\n\\frac{n(n+1)}{2} \\pmod{7}\n\\]'],
  ['maths in backticks', 'Use `\\frac{p}{q} \\pmod{n}` here.'],
  ['block maths', '$$\\frac{1}{2}$$'],
  ['inside a quote and table', '> Note \\(a \\pmod{5}\\)\n\n| f |\n|---|\n| $\\frac{1}{3}$ |'],
]) {
  test(`renders ${name}`, () => {
    const html = render(input);
    assert.match(html, /class="katex/);
    assert.doesNotMatch(html, /katex-error/);
    assert.doesNotMatch(visible(html), /\\(frac|pmod|equiv)/);
  });
}

test('a lone display formula becomes a scrollable block', () => {
  assert.match(render('$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$'), /katex-display/);
});

test('code, money and ordinary words are left alone', () => {
  for (const text of [
    '```latex\n\\frac{a}{b} costs $5\n```',
    '> ```solidity\n> string s = "\\frac{1}{2}";\n> ```',
    'Call `require(x > 0, "$");` first.',
    'Type `\\frac` to start a fraction.',
  ]) {
    assert.equal(prepareMath(text), text);
  }
  const html = render('It costs $5 today and $10 tomorrow.');
  assert.doesNotMatch(html, /katex/);
  assert.match(html, /\$5 today and \$10/);
});

test('sentence words and brackets stay outside a bare formula', () => {
  assert.equal(prepareMath('Take a \\frac{1}{2} share (see \\pmod{3}).'), 'Take a $\\frac{1}{2}$ share (see $\\pmod{3}$).');
});

test('preparing twice changes nothing more', () => {
  const once = prepareMath('x \\equiv 2 \\pmod{5}, cost $4, \\(y\\)\n\n$$z$$');
  assert.equal(prepareMath(once), once);
});

test('original text is split by slide without changing it', () => {
  assert.deepEqual(sourceSections('Slide 1\n  uint x;\n\nSlide 3\nB'), [
    { title: 'Slide 1', text: '  uint x;' },
    { title: 'Slide 3', text: 'B' },
  ]);
  assert.equal(ranges([1, 2, 3, 7]), '1–3, 7');
});
