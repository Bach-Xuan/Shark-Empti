'use client';

import katex from 'katex';
import 'katex/dist/katex.min.css';
import React,{ useMemo } from 'react';

interface LatexTextProps {
  text: string;
}

/**
 * A component that parses text and renders LaTeX expressions using KaTeX.
 * Supports inline ($...$) and block ($$...$$) math.
 */
export const MathText = React.memo(function MathText({ text }: LatexTextProps) {
  const parts = useMemo(() => {
    if (!text) return [];
    // Split by $$...$$ (block) or $...$ (inline)
    return text.split(/(\$\$[\s\S]+?\$\$|\$[^\$]+?\$)/g);
  }, [text]);

  // A single render may repeat a formula many times. Never share content
  // between components, learners or requests.
  const rendered = new Map<string, string>();
  let remaining = 128 * 1024;
  return (
    <span className="leading-relaxed">
      {parts.map((part, index) => {
        const displayMode = part.startsWith('$$') && part.endsWith('$$');
        if (!displayMode && !(part.startsWith('$') && part.endsWith('$'))) return <span key={index}>{part}</span>;
        let html = rendered.get(part);
        if (html === undefined) {
          const width = displayMode ? 2 : 1;
          try {
            html = katex.renderToString(part.slice(width, -width), { displayMode, throwOnError: false, trust: false });
          } catch {
            return <span key={index}>{part}</span>;
          }
          const size = part.length + html.length;
          if (rendered.size < 32 && size <= remaining) {
            rendered.set(part, html);
            remaining -= size;
          }
        }
        return <span key={index} className={displayMode ? 'block my-4 overflow-x-auto text-center' : 'inline-block px-1'}
          dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </span>
  );
});
