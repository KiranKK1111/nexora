/**
 * Renders the small Markdown subset lessons are written in: paragraphs,
 * `- ` bullet lists, `inline code` and **bold**. It builds React nodes
 * directly — no HTML strings — so lesson text can never inject markup.
 */
import { Fragment, type ReactNode } from 'react';

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;

export function renderInline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{renderInline(part.slice(2, -2))}</strong>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

type Block = { type: 'p'; text: string } | { type: 'ul'; items: string[] };

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of source.trim().split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map((l) => l.trimEnd());
    let paragraph: string[] = [];
    let items: string[] = [];
    const flush = () => {
      if (paragraph.length) blocks.push({ type: 'p', text: paragraph.join(' ') });
      if (items.length) blocks.push({ type: 'ul', items });
      paragraph = [];
      items = [];
    };
    for (const line of lines) {
      const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
      if (bullet) {
        if (paragraph.length) flush();
        items.push(bullet[1] ?? '');
      } else if (items.length && /^\s+\S/.test(line)) {
        items[items.length - 1] += ' ' + line.trim();
      } else {
        if (items.length) flush();
        if (line.trim()) paragraph.push(line.trim());
      }
    }
    flush();
  }
  return blocks;
}

export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={`rich ${className ?? ''}`}>
      {parseBlocks(text).map((block, i) =>
        block.type === 'p' ? (
          <p key={i}>{renderInline(block.text)}</p>
        ) : (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{renderInline(item)}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

/** One line of lesson text with inline formatting and no block wrapper. */
export function Inline({ text }: { text: string }) {
  return <>{renderInline(text)}</>;
}
