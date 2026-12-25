import { Fragment, type ReactNode } from 'react';

/**
 * Safe plain-text renderer: paragraphs preserve line breaks and `backtick`
 * spans become monospace chips. Nothing is interpreted as HTML.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(`[^`\n]+`)/g);
  return parts.map((part, index) => {
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={`${keyPrefix}-${index}`} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={`${keyPrefix}-${index}`}>{part}</Fragment>;
  });
}

export function NoteBody({ body }: { body: string }) {
  const blocks = body.replace(/\r\n/g, '\n').split(/\n{2,}/);

  return (
    <div className="note-body">
      {blocks.map((block, blockIndex) => {
        const lines = block.split('\n');
        return (
          <p key={blockIndex}>
            {lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {renderInline(line, `${blockIndex}-${lineIndex}`)}
                {lineIndex < lines.length - 1 ? '\n' : null}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
