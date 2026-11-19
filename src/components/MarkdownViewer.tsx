import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github-dark.css';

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
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[#0a192f] dark:text-[#e6f1ff]">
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
      className={`frogy-markdown max-w-none text-[#0a192f] dark:text-[#e6f1ff] ${
        compact ? 'text-[13px] leading-relaxed space-y-2' : 'text-sm sm:text-[15px] leading-relaxed space-y-3'
      } ${className}`}
    >
      <MarkdownErrorBoundary fallback={safeContent}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[
            [rehypeKatex, { throwOnError: false, strict: 'ignore' }],
            [rehypeHighlight, { ignoreMissing: true }],
          ]}
          components={{
            h1: ({ children }) => (
              <h1
                className={`font-display font-bold text-[#0a192f] dark:text-[#e6f1ff] border-b border-[#dbe7f7] dark:border-[#233554] pb-1.5 mt-4 first:mt-0 ${
                  compact ? 'text-base' : 'text-xl sm:text-2xl'
                }`}
              >
                {children}
              </h1>
            ),
            h2: ({ children }) => (
              <h2
                className={`font-display font-bold text-[#0369a1] dark:text-[#64ffda] mt-4 first:mt-0 ${
                  compact ? 'text-[15px]' : 'text-lg sm:text-xl'
                }`}
              >
                {children}
              </h2>
            ),
            h3: ({ children }) => (
              <h3
                className={`font-display font-bold text-[#0f766e] dark:text-[#64ffda] mt-3 first:mt-0 ${
                  compact ? 'text-sm' : 'text-base'
                }`}
              >
                {children}
              </h3>
            ),
            h4: ({ children }) => (
              <h4 className="font-display text-sm font-bold text-[#172a45] dark:text-[#cbd5f5] mt-2.5">
                {children}
              </h4>
            ),
            p: ({ children }) => <p className="leading-relaxed">{children}</p>,
            strong: ({ children }) => (
              <strong className="font-bold text-[#0a192f] dark:text-white">{children}</strong>
            ),
            em: ({ children }) => (
              <em className="italic text-[#1e3a5f] dark:text-[#cbd5f5]">{children}</em>
            ),
            ul: ({ children, className: ulClass }) => (
              <ul
                className={`space-y-1.5 ${
                  ulClass?.includes('contains-task-list') ? 'list-none pl-0' : 'list-disc pl-5'
                }`}
              >
                {children}
              </ul>
            ),
            ol: ({ children }) => (
              <ol className="list-decimal pl-5 space-y-1.5">{children}</ol>
            ),
            li: ({ children }) => <li className="leading-relaxed">{children}</li>,
            input: ({ type, checked }) => {
              if (type === 'checkbox') {
                return (
                  <span
                    aria-hidden="true"
                    className={`inline-flex items-center justify-center w-4 h-4 mr-2 rounded border text-[10px] align-middle ${
                      checked
                        ? 'bg-[#10b981] border-[#10b981] text-white'
                        : 'border-[#93b3db] dark:border-[#3b5984] bg-white dark:bg-[#0a192f]'
                    }`}
                  >
                    {checked ? '✓' : ''}
                  </span>
                );
              }
              return <input type={type} defaultChecked={checked} readOnly />;
            },
            blockquote: ({ children }) => (
              <blockquote className="pl-3.5 pr-3 py-2 border-l-4 border-[#FF4081] dark:border-[#64ffda] bg-[#edf4fc] dark:bg-[#0a192f]/75 rounded-r-xl text-[#172a45] dark:text-[#dbeafe]">
                {children}
              </blockquote>
            ),
            hr: () => <hr className="border-[#dbe7f7] dark:border-[#233554] my-3" />,
            a: ({ href, children }) => (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0284c7] dark:text-[#38bdf8] underline underline-offset-2 hover:text-[#FF4081]"
              >
                {children}
              </a>
            ),
            table: ({ children }) => (
              <div className="overflow-x-auto my-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554]">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  {children}
                </table>
              </div>
            ),
            thead: ({ children }) => (
              <thead className="bg-[#edf4fc] dark:bg-[#0a192f] border-b border-[#c5d6ec] dark:border-[#233554]">
                {children}
              </thead>
            ),
            th: ({ children }) => (
              <th className="px-3 py-2 font-semibold text-[#0a192f] dark:text-[#64ffda]">{children}</th>
            ),
            td: ({ children }) => (
              <td className="px-3 py-2 border-t border-[#dbe7f7] dark:border-[#233554]">{children}</td>
            ),
            pre: ({ children }) => (
              <pre className="rounded-xl bg-[#0b1526] text-[#e6f1ff] border border-[#233554] p-3.5 overflow-x-auto text-xs font-mono leading-relaxed shadow-inner [&_code]:bg-transparent [&_code]:border-0 [&_code]:p-0 [&_code]:mx-0 [&_code]:text-inherit [&_code]:text-xs">
                {children}
              </pre>
            ),
            code: ({ className: codeClass, children }) => {
              const isBlock =
                Boolean(codeClass && /language-|hljs/.test(codeClass)) ||
                (typeof children === 'string' && children.includes('\n'));
              if (isBlock) {
                return <code className={`${codeClass || ''} font-mono text-xs`}>{children}</code>;
              }
              return (
                <code className="px-1.5 py-0.5 mx-0.5 rounded-md bg-[#e6f1ff] dark:bg-[#0a192f] border border-[#c5d6ec]/70 dark:border-[#233554] text-[#0f766e] dark:text-[#64ffda] font-mono text-[0.86em]">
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
