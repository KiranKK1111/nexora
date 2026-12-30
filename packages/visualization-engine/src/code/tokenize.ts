/**
 * A deliberately small syntax tokenizer for the code panels.
 * It is not a parser: it recognises comments, strings, numbers, annotations,
 * keywords and capitalised type names — enough to make code readable without
 * shipping a highlighting library to every lesson page.
 */

export type TokenKind = 'plain' | 'comment' | 'string' | 'number' | 'keyword' | 'type' | 'annotation';

export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS: Record<string, ReadonlySet<string>> = {
  java: new Set(
    'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while var record sealed permits non-sealed yield true false null module requires exports opens uses provides with to'.split(
      ' ',
    ),
  ),
  python: new Set(
    'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield True False None match case'.split(
      ' ',
    ),
  ),
  javascript: new Set(
    'async await break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while yield true false null undefined interface type enum implements readonly'.split(
      ' ',
    ),
  ),
};
KEYWORDS.typescript = KEYWORDS.javascript as ReadonlySet<string>;

const C_LIKE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(@[A-Za-z_]\w*)|(\b0[xXbB][\da-fA-F_]+[lL]?\b|\b\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?[fFdDlL]?\b)|([A-Za-z_$][\w$]*)/g;
const HASH_COMMENT =
  /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(@[A-Za-z_]\w*)|(\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([A-Za-z_]\w*)/g;

/** Splits source code into lines of tokens. */
export function tokenize(code: string, language = 'java'): Token[][] {
  const keywords = KEYWORDS[language] ?? KEYWORDS.java!;
  const pattern = new RegExp(language === 'python' ? HASH_COMMENT.source : C_LIKE.source, 'g');
  const tokens: Token[] = [];
  let last = 0;
  for (let m = pattern.exec(code); m; m = pattern.exec(code)) {
    if (m.index > last) tokens.push({ kind: 'plain', text: code.slice(last, m.index) });
    const text = m[0];
    let kind: TokenKind = 'plain';
    if (m[1]) kind = 'comment';
    else if (m[2]) kind = 'string';
    else if (m[3]) kind = 'annotation';
    else if (m[4]) kind = 'number';
    else if (keywords.has(text)) kind = 'keyword';
    else if (/^[A-Z][A-Za-z0-9]*[a-z]/.test(text) || /^[A-Z]$/.test(text)) kind = 'type';
    tokens.push({ kind, text });
    last = m.index + text.length;
  }
  if (last < code.length) tokens.push({ kind: 'plain', text: code.slice(last) });

  const lines: Token[][] = [[]];
  for (const token of tokens) {
    const parts = token.text.split('\n');
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1]!.push({ kind: token.kind, text: part });
    });
  }
  // A trailing newline in the source should not render as an empty last line.
  while (lines.length > 1 && lines[lines.length - 1]!.length === 0) lines.pop();
  return lines;
}
