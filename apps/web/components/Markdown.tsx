import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Lesson and course text written by teachers. react-markdown never renders raw HTML, so user content
 * cannot inject scripts (BR-SEC-12). Links open safely; images are not allowed in R1 (no file store yet).
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        disallowedElements={['img']}
        components={{
          a: ({ href, children: c }) => (
            <a href={href} rel="noopener noreferrer nofollow" target="_blank">
              {c}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
