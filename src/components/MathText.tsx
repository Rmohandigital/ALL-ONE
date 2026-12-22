import { useMemo, type ReactNode } from 'react';
import katex from 'katex';
import { parseInlineSegments, parseMathBlocks } from '../utils/mathFormat';

interface MathTextProps {
  text: string;
  className?: string;
}

function renderKatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      trust: false,
      strict: 'ignore',
      output: 'htmlAndMathml',
    });
  } catch {
    return '';
  }
}

function renderInline(value: string, keyPrefix: string): ReactNode[] {
  const segments = parseInlineSegments(value);
  return segments.map((seg, idx) => {
    if (seg.type === 'inline-math') {
      const html = renderKatex(seg.value, false);
      if (!html) {
        return (
          <code
            key={`${keyPrefix}-imf-${idx}`}
            className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-[0.92em] font-mono"
          >
            {seg.value}
          </code>
        );
      }
      return (
        <span
          key={`${keyPrefix}-im-${idx}`}
          className="math-inline inline-block align-baseline px-0.5 max-w-full overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }
    if (seg.type === 'bold') {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900 dark:text-slate-100">
          {seg.value}
        </strong>
      );
    }
    if (seg.type === 'code') {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[0.88em] font-mono text-slate-800 dark:text-slate-100"
        >
          {seg.value}
        </code>
      );
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{seg.value}</span>;
  });
}

function renderMultilineInline(value: string, keyPrefix: string): ReactNode[] {
  const lines = value.split('\n');
  if (lines.length === 1) {
    return renderInline(lines[0], `${keyPrefix}-l0`);
  }
  const nodes: ReactNode[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) nodes.push(<br key={`${keyPrefix}-br-${idx}`} />);
    nodes.push(...renderInline(line, `${keyPrefix}-l${idx}`));
  });
  return nodes;
}

export function MathText({ text, className = '' }: MathTextProps) {
  const blocks = useMemo(() => parseMathBlocks(text || ''), [text]);

  if (!text || blocks.length === 0) return null;

  return (
    <div className={`math-prose min-w-0 max-w-full break-words leading-relaxed space-y-2.5 ${className}`}>
      {blocks.map((block, idx) => {
        if (block.type === 'display-math') {
          const html = renderKatex(block.value, true);
          if (!html) {
            return (
              <pre
                key={`dmf-${idx}`}
                className="my-2.5 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs font-mono text-slate-800 dark:text-slate-100"
              >
                {block.value}
              </pre>
            );
          }
          return (
            <div
              key={`dm-${idx}`}
              className="math-display my-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-3 text-center"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        if (block.type === 'heading') {
          const isFinal = /^FINAL ANSWER$/i.test(block.value);
          const headingClass = isFinal
            ? 'mt-3 pt-2 text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400 border-t border-slate-200 dark:border-slate-700'
            : block.level <= 2
              ? 'mt-3 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100'
              : 'mt-2.5 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300';
          return (
            <div key={`h-${idx}`} className={headingClass}>
              {renderInline(block.value, `h-${idx}`)}
            </div>
          );
        }

        if (block.type === 'list-item') {
          return (
            <div key={`li-${idx}`} className="flex items-start gap-2 pl-1">
              <span className="shrink-0 font-semibold text-blue-600 dark:text-blue-400 tabular-nums select-none">
                {block.ordered ? block.marker : '•'}
              </span>
              <div className="min-w-0 flex-1">
                {renderMultilineInline(block.value, `li-${idx}`)}
              </div>
            </div>
          );
        }

        if (block.type === 'hr') {
          return <hr key={`hr-${idx}`} className="my-2 border-slate-200 dark:border-slate-700" />;
        }

        return (
          <p key={`p-${idx}`} className="min-w-0">
            {renderMultilineInline(block.value, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}
