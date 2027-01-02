import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

export const remarkPlugins = [remarkGfm, remarkMath];
// A formula that cannot be parsed is shown as its source text, not as a crash.
export const rehypePlugins = [[rehypeKatex, { throwOnError: false, strict: 'ignore' }]];
