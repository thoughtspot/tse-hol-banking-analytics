"use client";

import { marked, type Token, type Tokens } from "marked";
import { Fragment, useMemo, type ReactNode } from "react";

/**
 * Renders a Markdown reply as React elements. It never builds an HTML string
 * or uses innerHTML, so nothing in the text can inject markup: raw HTML is
 * shown as plain text, images are dropped, and links are rendered as plain
 * text (Banksy users can't open ThoughtSpot, so there is nothing to link to).
 */

const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};
const ENTITY_PATTERN = /&(?:amp|lt|gt|quot|#39);/g;
const THOUGHTSPOT_HOST = process.env.NEXT_PUBLIC_THOUGHTSPOT_HOST ?? "";

/** marked HTML-escapes inline text tokens; React escapes again, so undo it. */
function decode(text: string): string {
  return text.replace(ENTITY_PATTERN, (entity) => HTML_ENTITIES[entity] ?? entity);
}

function hostOf(value: string): string {
  try {
    return new URL(value.includes("://") ? value : `https://${value}`).host;
  } catch {
    return "";
  }
}

/** Belt and braces: drops any URL on the ThoughtSpot host from displayed text. */
function removeThoughtSpotUrls(markdown: string): string {
  const host = hostOf(THOUGHTSPOT_HOST.trim().replace(/^["']|["']$/g, ""));
  if (!host) return markdown;
  const escaped = host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return markdown.replace(
    new RegExp(`(?:https?:)?//${escaped}[^\\s"'<>)\\]]*`, "gi"),
    "",
  );
}

function renderInline(tokens: Token[] | undefined, keyPrefix: string): ReactNode[] {
  return (tokens ?? []).map((token, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (token.type) {
      case "text": {
        const text = token as Tokens.Text;
        if (text.tokens?.length) return <Fragment key={key}>{renderInline(text.tokens, key)}</Fragment>;
        return <Fragment key={key}>{(text as { escaped?: boolean }).escaped ? text.text : decode(text.text)}</Fragment>;
      }
      case "escape":
        return <Fragment key={key}>{(token as Tokens.Escape).text}</Fragment>;
      case "strong":
        return <strong key={key}>{renderInline((token as Tokens.Strong).tokens, key)}</strong>;
      case "em":
        return <em key={key}>{renderInline((token as Tokens.Em).tokens, key)}</em>;
      case "del":
        return <del key={key}>{renderInline((token as Tokens.Del).tokens, key)}</del>;
      case "codespan":
        return (
          <code key={key} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em]">
            {(token as Tokens.Codespan).text}
          </code>
        );
      case "br":
        return <br key={key} />;
      case "link":
        return <Fragment key={key}>{renderInline((token as Tokens.Link).tokens, key)}</Fragment>;
      case "image":
        return <Fragment key={key}>{decode((token as Tokens.Image).text)}</Fragment>;
      default:
        // Inline raw HTML and anything unknown is shown as inert text.
        return <Fragment key={key}>{decode(token.raw)}</Fragment>;
    }
  });
}

const ALIGN_CLASS = { left: "text-left", center: "text-center", right: "text-right" } as const;

function renderBlocks(tokens: Token[], keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  tokens.forEach((token, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (token.type) {
      case "space":
      case "def":
        return;
      case "heading": {
        const heading = token as Tokens.Heading;
        const Heading = heading.depth <= 2 ? "h3" : "h4";
        nodes.push(
          <Heading key={key} className="mt-3 mb-1 text-sm font-semibold text-navy-900 first:mt-0">
            {renderInline(heading.tokens, key)}
          </Heading>,
        );
        return;
      }
      case "paragraph":
        nodes.push(<p key={key} className="my-2 first:mt-0 last:mb-0">{renderInline((token as Tokens.Paragraph).tokens, key)}</p>);
        return;
      case "text": {
        const text = token as Tokens.Text;
        nodes.push(<p key={key} className="my-2 first:mt-0 last:mb-0">{text.tokens ? renderInline(text.tokens, key) : decode(text.text)}</p>);
        return;
      }
      case "list": {
        const list = token as Tokens.List;
        const items = list.items.map((item, itemIndex) => {
          const itemKey = `${key}-${itemIndex}`;
          return (
            <li key={itemKey} className="my-0.5">
              {item.task && <input type="checkbox" checked={item.checked === true} disabled readOnly className="mr-1.5 align-middle" />}
              {renderBlocks(item.tokens, itemKey)}
            </li>
          );
        });
        nodes.push(
          list.ordered ? (
            <ol key={key} start={typeof list.start === "number" ? list.start : undefined} className="my-2 list-decimal pl-5">{items}</ol>
          ) : (
            <ul key={key} className="my-2 list-disc pl-5">{items}</ul>
          ),
        );
        return;
      }
      case "table": {
        const table = token as Tokens.Table;
        nodes.push(
          <div key={key} className="my-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  {table.header.map((cell, cellIndex) => (
                    <th key={cellIndex} className={`border-b border-slate-300 px-2 py-1 font-semibold ${ALIGN_CLASS[cell.align ?? "left"]}`}>
                      {renderInline(cell.tokens, `${key}-h${cellIndex}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="odd:bg-slate-50">
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex} className={`border-b border-slate-200 px-2 py-1 ${ALIGN_CLASS[cell.align ?? "left"]}`}>
                        {renderInline(cell.tokens, `${key}-${rowIndex}-${cellIndex}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        return;
      }
      case "code":
        nodes.push(
          <pre key={key} className="my-2 overflow-x-auto rounded-lg bg-slate-100 p-2.5 font-mono text-xs">
            <code>{(token as Tokens.Code).text}</code>
          </pre>,
        );
        return;
      case "blockquote":
        nodes.push(
          <blockquote key={key} className="my-2 border-l-2 border-slate-300 pl-3 text-muted">
            {renderBlocks((token as Tokens.Blockquote).tokens, key)}
          </blockquote>,
        );
        return;
      case "hr":
        nodes.push(<hr key={key} className="my-3 border-slate-200" />);
        return;
      default:
        // Block-level raw HTML is shown as inert text.
        nodes.push(<p key={key} className="my-2 whitespace-pre-wrap">{token.raw}</p>);
    }
  });
  return nodes;
}

export default function BanksyMarkdown({ content }: { content: string }) {
  const blocks = useMemo(
    () => renderBlocks(marked.lexer(removeThoughtSpotUrls(content), { gfm: true }), "md"),
    [content],
  );
  return <div className="break-words">{blocks}</div>;
}
