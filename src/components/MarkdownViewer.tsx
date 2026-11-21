import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github.css';

const MARKDOWN_SANITIZE_SCHEMA = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code || []), ['className']],
    span: [...(defaultSchema.attributes?.span || []), ['className'], ['style']],
    div: [...(defaultSchema.attributes?.div || []), ['className']],
    math: [['xmlns']],
    annotation: [['encoding']],
  },
};

function sanitizeMarkdownUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '#';
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed, 'https://animalstudy.local');
    if (['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
      return trimmed;
    }
  } catch {
    return '#';
  }
  return '#';
}

interface MarkdownErrorState {
  hasError: boolean;
}

class MarkdownErrorBoundary extends React.Component<
  { fallback: string; children: React.ReactNode },
  MarkdownErrorState
> {
  constructor(props: { fallback: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): MarkdownErrorState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: { fallback: string }) {
    if (prevProps.fallback !== this.props.fallback && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <pre className="whitespace-pre-wrap font-sans text-[15px] leading-relaxed text-[var(--ink)]">
          {this.props.fallback}
        </pre>
      );
    }
    return this.props.children;
  }
}

interface MarkdownViewerProps {
  content: string;
  compact?: boolean;
  className?: string;
}

export function MarkdownViewer({ content, compact = false, className = '' }: MarkdownViewerProps) {
  const safeContent = typeof content === 'string' ? content : '';

  return (
    <div
      className={`frogy-markdown max-w-none text-[var(--ink)] ${
        compact
          ? 'text-[14px] leading-relaxed space-y-2.5'
          : 'text-[15px] sm:text-[16px] leading-relaxed space-y-3.5'
      } ${className}`}
    >
      <MarkdownErrorBoundary fallback={safeContent}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          urlTransform={sanitizeMarkdownUrl}
          rehypePlugins={[
            [rehypeSanitize, MARKDOWN_SANITIZE_SCHEMA],
            [rehypeKatex, { throwOnError: false, strict: 'ignore' }],
            [rehypeHighlight, { ignoreMissing: true }],
          ]}
          components={{
            h1: ({ children }) => (
              <h1
                className={`font-display font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] border-b border-[var(--line)] pb-2 mt-5 first:mt-0 ${
                  compact ? 'text-[17px]' : 'text-[22px] sm:text-[24px]'
                }`}
              >
                {children}
              </h1>
            ),
            h2: ({ children }) => (
              <h2
                className={`font-display font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] mt-5 first:mt-0 ${
                  compact ? 'text-[15px]' : 'text-[19px] sm:text-[20px]'
                }`}
              >
                {children}
              </h2>
            ),
            h3: ({ children }) => (
              <h3
                className={`font-display font-semibold text-[var(--green)] mt-4 first:mt-0 ${
                  compact ? 'text-[14px]' : 'text-[17px]'
                }`}
              >
                {children}
              </h3>
            ),
            h4: ({ children }) => (
              <h4 className="font-display text-[15px] font-semibold text-[var(--ink)] mt-3">
                {children}
              </h4>
            ),
            p: ({ children }) => <p className="leading-relaxed text-[var(--ink)]">{children}</p>,
            strong: ({ children }) => (
              <strong className="font-semibold text-[var(--ink)]">{children}</strong>
            ),
            em: ({ children }) => <em className="italic text-[var(--ink)]/90">{children}</em>,
            ul: ({ children, className: ulClass }) => (
              <ul
                className={`space-y-1.5 ${
                  ulClass?.includes('contains-task-list') ? 'list-none pl-0' : 'list-disc pl-5'
                }`}
              >
                {children}
              </ul>
            ),
            ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1.5">{children}</ol>,
            li: ({ children }) => <li className="leading-relaxed">{children}</li>,
            input: ({ type, checked }) => {
              if (type === 'checkbox') {
                return (
                  <span
                    aria-hidden="true"
                    className={`inline-flex items-center justify-center w-4 h-4 mr-2 rounded border text-[11px] align-middle ${
                      checked
                        ? 'bg-[var(--green)] border-[var(--green)] text-white'
                        : 'border-[var(--muted)]/50 bg-[var(--surface)]'
                    }`}
                  >
                    {checked ? '✓' : ''}
                  </span>
                );
              }
              return <input type={type} defaultChecked={checked} readOnly />;
            },
            blockquote: ({ children }) => (
              <blockquote className="pl-4 pr-3 py-2.5 border-l-4 border-[var(--green)] bg-[var(--green-light)]/50 rounded-r-[12px] text-[var(--ink)]">
                {children}
              </blockquote>
            ),
            hr: () => <hr className="border-[var(--line)] my-4" />,
            a: ({ href, children }) => {
              const safeHref = href ? sanitizeMarkdownUrl(href) : '#';
              return (
                <a
                  href={safeHref}
                  target={safeHref.startsWith('#') ? undefined : '_blank'}
                  rel="noopener noreferrer"
                  className="text-[var(--green-dark)] dark:text-[#7CE0B0] underline underline-offset-2 hover:opacity-80"
                >
                  {children}
                </a>
              );
            },
            table: ({ children }) => (
              <div className="overflow-x-auto my-2 rounded-[14px] border border-[var(--line)]">
                <table className="w-full text-left border-collapse text-[14px]">{children}</table>
              </div>
            ),
            thead: ({ children }) => (
              <thead className="bg-[var(--soft)] border-b border-[var(--line)]">{children}</thead>
            ),
            th: ({ children }) => (
              <th className="px-3.5 py-2.5 font-semibold text-[var(--ink)]">{children}</th>
            ),
            td: ({ children }) => (
              <td className="px-3.5 py-2.5 border-t border-[var(--line)]">{children}</td>
            ),
            pre: ({ children }) => (
              <pre className="rounded-[14px] bg-[var(--soft)] text-[var(--ink)] border border-[var(--line)] p-4 overflow-x-auto text-[13px] font-mono leading-relaxed [&_code]:bg-transparent [&_code]:border-0 [&_code]:p-0 [&_code]:mx-0 [&_code]:text-inherit [&_code]:text-[13px]">
                {children}
              </pre>
            ),
            code: ({ className: codeClass, children }) => {
              const isBlock =
                Boolean(codeClass && /language-|hljs/.test(codeClass)) ||
                (typeof children === 'string' && children.includes('\n'));
              if (isBlock) {
                return <code className={`${codeClass || ''} font-mono text-[13px]`}>{children}</code>;
              }
              return (
                <code className="px-1.5 py-0.5 mx-0.5 rounded-md bg-[var(--soft)] border border-[var(--line)] text-[var(--green-dark)] dark:text-[#7CE0B0] font-mono text-[0.88em]">
                  {children}
                </code>
              );
            },
          }}
        >
          {safeContent}
        </ReactMarkdown>
      </MarkdownErrorBoundary>
    </div>
  );
}
