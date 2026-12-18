export interface BrowseSearchableItem {
  name?: string;
  title?: string;
  sourceBadge?: string;
  sourceName?: string;
  genres?: string | string[];
  tags?: string | string[];
  summary?: string;
  description?: string;
  categories?: string | string[];
  keywords?: string | string[];
}

export type QueryAstNode =
  | { type: 'term'; value: string }
  | { type: 'not'; operand: QueryAstNode }
  | { type: 'and'; left: QueryAstNode; right: QueryAstNode }
  | { type: 'or'; left: QueryAstNode; right: QueryAstNode };

type QueryToken =
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'and' }
  | { type: 'or' }
  | { type: 'not' }
  | { type: 'term'; value: string; quoted: boolean };

export interface ParsedBrowseQuery {
  ast: QueryAstNode | null;
  hadSyntaxFallback: boolean;
}

export interface CompiledBrowseMatcher {
  matches: (haystack: string) => boolean;
  hadSyntaxFallback: boolean;
}

export interface BrowseMatcherOptions {
  query?: string;
  includeChips?: string[];
  excludeChips?: string[];
  /** Optional OR-matched terms (e.g. legacy genre selection). */
  anyOfTerms?: string[];
}

function normalizeFieldToStrings(
  value: string | string[] | undefined,
): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string => typeof entry === 'string')
      .map(entry => entry.trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  return [];
}

/**
 * Flattens all returned novel metadata fields into a single normalized
 * lowercase searchable haystack so plugin differences between "genre",
 * "tag", "category", "keyword", title, and summary do not drop matches.
 */
export function flattenNovelSearchHaystack(item: BrowseSearchableItem): string {
  const parts: string[] = [
    ...normalizeFieldToStrings(item.name),
    ...normalizeFieldToStrings(item.title),
    ...normalizeFieldToStrings(item.genres),
    ...normalizeFieldToStrings(item.tags),
    ...normalizeFieldToStrings(item.categories),
    ...normalizeFieldToStrings(item.keywords),
    ...normalizeFieldToStrings(item.summary),
    ...normalizeFieldToStrings(item.description),
    ...normalizeFieldToStrings(item.sourceBadge),
    ...normalizeFieldToStrings(item.sourceName),
  ];
  return parts.join(' ').toLowerCase().replace(/\s+/g, ' ').trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Matches a single normalized term or multi-word phrase against a lowercase
 * haystack. Short alphanumeric tokens (<= 2 chars, e.g. "BL", "GL") use
 * non-alphanumeric boundaries so "BL" doesn't match "black" or "able".
 */
export function matchesBrowseTerm(haystack: string, rawTerm: string): boolean {
  const term = rawTerm.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!term) return true;
  if (/^[a-z0-9]{1,2}$/.test(term)) {
    const pattern = new RegExp(
      `(?:^|[^a-z0-9])${escapeRegExp(term)}(?:$|[^a-z0-9])`,
    );
    return pattern.test(haystack);
  }
  return haystack.includes(term);
}

/**
 * Tokenizes a boolean browse query supporting:
 * - Case-insensitive AND, OR, NOT
 * - Shorthand | (OR), & / && (AND), -term / -"phrase" (NOT)
 * - Parentheses ( ... )
 * - Quoted multi-word phrases "shounen ai"
 * Never throws on malformed input.
 */
export function tokenizeBrowseQuery(rawQuery: string): {
  tokens: QueryToken[];
  hadSyntaxFallback: boolean;
} {
  const tokens: QueryToken[] = [];
  let hadSyntaxFallback = false;
  const input = (rawQuery ?? '').replace(/\s+/g, ' ').trim();
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (ch === ' ') {
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }

    if (ch === '|') {
      // Collapse repeated || gracefully
      if (input[i + 1] === '|') {
        i += 2;
      } else {
        i += 1;
      }
      tokens.push({ type: 'or' });
      continue;
    }

    if (ch === '&') {
      if (input[i + 1] === '&') {
        i += 2;
      } else {
        i += 1;
      }
      tokens.push({ type: 'and' });
      continue;
    }

    // Leading `-` before a word, quote, or group acts as NOT shorthand
    if (ch === '-') {
      const next = input[i + 1];
      if (
        next &&
        next !== ' ' &&
        next !== ')' &&
        next !== '|' &&
        next !== '&'
      ) {
        tokens.push({ type: 'not' });
        i += 1;
        continue;
      }
      // Bare dash punctuation — ignore safely
      hadSyntaxFallback = true;
      i += 1;
      continue;
    }

    // Quoted multi-word phrase
    if (ch === '"') {
      i += 1;
      let phrase = '';
      let closed = false;
      while (i < input.length) {
        if (input[i] === '\\' && i + 1 < input.length) {
          phrase += input[i + 1];
          i += 2;
          continue;
        }
        if (input[i] === '"') {
          closed = true;
          i += 1;
          break;
        }
        phrase += input[i];
        i += 1;
      }
      if (!closed) {
        hadSyntaxFallback = true;
      }
      const normalized = phrase.replace(/\s+/g, ' ').trim().toLowerCase();
      if (normalized) {
        tokens.push({ type: 'term', value: normalized, quoted: true });
      }
      continue;
    }

    // Unquoted word / token up to whitespace or delimiter
    let word = '';
    while (
      i < input.length &&
      input[i] !== ' ' &&
      input[i] !== '(' &&
      input[i] !== ')' &&
      input[i] !== '|' &&
      input[i] !== '&' &&
      input[i] !== '"'
    ) {
      word += input[i];
      i += 1;
    }

    const cleaned = word.replace(/^[,;:]+|[,;:]+$/g, '').trim();
    if (!cleaned) {
      continue;
    }

    const upper = cleaned.toUpperCase();
    if (upper === 'AND') {
      tokens.push({ type: 'and' });
    } else if (upper === 'OR') {
      tokens.push({ type: 'or' });
    } else if (upper === 'NOT') {
      tokens.push({ type: 'not' });
    } else {
      // Strip pure punctuation-only tokens gracefully
      const hasAlnum = /[a-z0-9]/i.test(cleaned);
      if (hasAlnum) {
        tokens.push({
          type: 'term',
          value: cleaned.toLowerCase(),
          quoted: false,
        });
      } else {
        hadSyntaxFallback = true;
      }
    }
  }

  return { tokens, hadSyntaxFallback };
}

/**
 * Recursive-descent parser for boolean browse queries.
 * Precedence: OR (lowest) < AND (implicit or explicit) < NOT (highest).
 * Gracefully recovers from unbalanced parens or dangling operators without throwing.
 */
export function parseBrowseQuery(rawQuery: string): ParsedBrowseQuery {
  const { tokens, hadSyntaxFallback: tokenizerFallback } =
    tokenizeBrowseQuery(rawQuery);
  let hadSyntaxFallback = tokenizerFallback;

  if (tokens.length === 0) {
    return { ast: null, hadSyntaxFallback };
  }

  let pos = 0;

  const peek = (): QueryToken | undefined => tokens[pos];
  const consume = (): QueryToken | undefined => {
    const tok = tokens[pos];
    pos += 1;
    return tok;
  };

  const canStartPrimary = (tok: QueryToken | undefined): boolean =>
    Boolean(
      tok &&
      (tok.type === 'term' || tok.type === 'lparen' || tok.type === 'not'),
    );

  const parseOr = (): QueryAstNode | null => {
    let left = parseAnd();
    while (peek()?.type === 'or') {
      consume(); // consume OR
      const right = parseAnd();
      if (!left && right) {
        hadSyntaxFallback = true;
        left = right;
      } else if (left && !right) {
        hadSyntaxFallback = true;
      } else if (left && right) {
        left = { type: 'or', left, right };
      } else {
        hadSyntaxFallback = true;
      }
    }
    return left;
  };

  const parseAnd = (): QueryAstNode | null => {
    let left = parseNot();
    while (true) {
      const next = peek();
      if (!next) break;

      if (next.type === 'and') {
        consume();
        const right = parseNot();
        if (!left && right) {
          hadSyntaxFallback = true;
          left = right;
        } else if (left && !right) {
          hadSyntaxFallback = true;
        } else if (left && right) {
          left = { type: 'and', left, right };
        } else {
          hadSyntaxFallback = true;
        }
        continue;
      }

      if (canStartPrimary(next)) {
        // Implicit AND between adjacent terms/groups
        const right = parseNot();
        if (left && right) {
          left = { type: 'and', left, right };
        } else if (right) {
          left = right;
        }
        continue;
      }

      break;
    }
    return left;
  };

  const parseNot = (): QueryAstNode | null => {
    if (peek()?.type === 'not') {
      consume();
      const operand = parseNot();
      if (!operand) {
        hadSyntaxFallback = true;
        return null;
      }
      return { type: 'not', operand };
    }
    return parsePrimary();
  };

  const parsePrimary = (): QueryAstNode | null => {
    const tok = peek();
    if (!tok) return null;

    if (tok.type === 'term') {
      consume();
      return { type: 'term', value: tok.value };
    }

    if (tok.type === 'lparen') {
      consume(); // consume '('
      const inner = parseOr();
      if (peek()?.type === 'rparen') {
        consume(); // consume ')'
      } else {
        // Unclosed '(' — recover gracefully
        hadSyntaxFallback = true;
      }
      if (!inner) {
        hadSyntaxFallback = true;
      }
      return inner;
    }

    // Unexpected binary operator or stray ')' — skip and flag fallback
    if (tok.type === 'rparen' || tok.type === 'and' || tok.type === 'or') {
      hadSyntaxFallback = true;
      consume();
      return null;
    }

    return null;
  };

  let ast: QueryAstNode | null = null;
  while (pos < tokens.length) {
    const next = parseOr();
    if (next) {
      ast = ast ? { type: 'and', left: ast, right: next } : next;
    } else if (pos < tokens.length) {
      // Skip any stray token so we never loop infinitely
      hadSyntaxFallback = true;
      pos += 1;
    }
  }

  // Last-resort safeguard: if everything was malformed, match raw non-empty phrase
  if (!ast) {
    const fallbackTerms = tokens
      .filter(
        (t): t is Extract<QueryToken, { type: 'term' }> => t.type === 'term',
      )
      .map(t => t.value);
    if (fallbackTerms.length > 0) {
      hadSyntaxFallback = true;
      ast = fallbackTerms.reduce<QueryAstNode | null>(
        (acc, value) =>
          acc
            ? { type: 'and', left: acc, right: { type: 'term', value } }
            : { type: 'term', value },
        null,
      );
    }
  }

  return { ast, hadSyntaxFallback };
}

export function evaluateBrowseQuery(
  ast: QueryAstNode | null,
  haystack: string,
): boolean {
  if (!ast) return true;
  switch (ast.type) {
    case 'term':
      return matchesBrowseTerm(haystack, ast.value);
    case 'not':
      return !evaluateBrowseQuery(ast.operand, haystack);
    case 'and':
      return (
        evaluateBrowseQuery(ast.left, haystack) &&
        evaluateBrowseQuery(ast.right, haystack)
      );
    case 'or':
      return (
        evaluateBrowseQuery(ast.left, haystack) ||
        evaluateBrowseQuery(ast.right, haystack)
      );
  }
}

/**
 * Compiles a main boolean query plus optional quick Include / Exclude chips
 * and optional OR-matched terms into a single flattened-field matcher.
 */
export function compileBrowseMatcher(
  options: BrowseMatcherOptions = {},
): CompiledBrowseMatcher {
  const { ast, hadSyntaxFallback } = parseBrowseQuery(options.query ?? '');
  const includeChips = (options.includeChips ?? [])
    .map(c => c.trim().toLowerCase())
    .filter(Boolean);
  const excludeChips = (options.excludeChips ?? [])
    .map(c => c.trim().toLowerCase())
    .filter(Boolean);
  const anyOfTerms = (options.anyOfTerms ?? [])
    .map(c => c.trim().toLowerCase())
    .filter(Boolean);

  const matches = (haystack: string): boolean => {
    if (ast && !evaluateBrowseQuery(ast, haystack)) {
      return false;
    }
    if (
      anyOfTerms.length > 0 &&
      !anyOfTerms.some(term => matchesBrowseTerm(haystack, term))
    ) {
      return false;
    }
    if (
      includeChips.length > 0 &&
      !includeChips.every(chip => matchesBrowseTerm(haystack, chip))
    ) {
      return false;
    }
    if (
      excludeChips.length > 0 &&
      excludeChips.some(chip => matchesBrowseTerm(haystack, chip))
    ) {
      return false;
    }
    return true;
  };

  return { matches, hadSyntaxFallback };
}
