import ReactMarkdown from 'react-markdown';
import 'katex/dist/katex.min.css';
import { rehypePlugins, remarkPlugins } from '../lib/markdownPlugins.js';
import { prepareMath } from '../lib/mathText.js';

const styled = (Tag, className) =>
  function Styled({ node, ...props }) {
    return <Tag className={className} {...props} />;
  };

const textOf = (node) => node.value ?? (node.children ?? []).map(textOf).join('');

const components = {
  h1: styled('h3', 'mt-8 mb-3 text-xl font-bold tracking-tight text-slate-900 first:mt-0'),
  h2: styled('h3', 'mt-8 mb-3 border-b border-slate-200 pb-2 text-lg font-bold tracking-tight text-slate-900 first:mt-0'),
  h3: styled('h4', 'mt-5 mb-2 text-base font-semibold text-indigo-700'),
  h4: styled('h5', 'mt-4 mb-1.5 text-sm font-semibold text-slate-900'),
  p: styled('p', 'my-3'),
  ul: styled('ul', 'my-3 list-disc space-y-1.5 pl-5 marker:text-indigo-400'),
  ol: styled('ol', 'my-3 list-decimal space-y-1.5 pl-5 marker:text-indigo-500'),
  blockquote: ({ node, ...props }) => (
    <blockquote
      className={
        textOf(node).trimStart().startsWith('Added by AI')
          ? 'my-4 rounded-xl border border-dashed border-amber-400 bg-amber-50 px-4 py-2 [&>p:first-child]:text-xs [&>p:first-child]:text-amber-900'
          : 'my-3 rounded-r-lg border-l-4 border-indigo-300 bg-indigo-50/60 px-4 py-1'
      }
      {...props}
    />
  ),
  table: ({ node, ...props }) => (
    <div className="my-4 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-left text-sm" {...props} />
    </div>
  ),
  th: styled('th', 'bg-slate-50 px-3 py-2 font-semibold text-slate-900'),
  td: styled('td', 'border-t border-slate-100 px-3 py-2 align-top'),
  pre: styled('pre', 'my-4 overflow-x-auto rounded-xl bg-slate-900 p-4 text-xs leading-relaxed text-slate-100 sm:text-sm [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-inherit'),
  code: styled('code', 'rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.9em] text-indigo-800'),
  // Notes come from uploaded files, so links from them are shown as text only.
  a: ({ children }) => <span className="underline decoration-dotted">{children}</span>,
};

/** Renders AI-written Markdown. Raw HTML is ignored and images are never loaded. */
export default function Markdown({ children }) {
  return (
    <div className="mx-auto max-w-3xl text-[0.9375rem] leading-7 text-slate-700 sm:text-sm sm:leading-7">
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={components}
        disallowedElements={['img']}
      >
        {prepareMath(children)}
      </ReactMarkdown>
    </div>
  );
}
