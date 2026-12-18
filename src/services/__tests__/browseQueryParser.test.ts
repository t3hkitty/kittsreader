import {
  compileBrowseMatcher,
  flattenNovelSearchHaystack,
  matchesBrowseTerm,
  parseBrowseQuery,
} from '../browseQueryParser';
import { applyClientSideBrowseFilters } from '../browseFilters';

describe('browseQueryParser', () => {
  const novels = [
    {
      name: 'Transmigrated as a System Host',
      genres: ['BL'],
      tags: ['Comedy'],
      summary: 'A lighthearted story about love.',
      sourceBadge: 'SiteA',
    },
    {
      name: 'Black Blade Chronicles',
      genres: ['Action'],
      tags: ['System', 'Harem'],
      description: 'An able swordsman sheds blood in a dark world.',
      sourceBadge: 'SiteB',
    },
    {
      name: 'Warm Winter Tea',
      categories: ['Shounen Ai'],
      keywords: ['Slice of Life', 'System'],
      summary: 'Two rivals bond over a cozy tea shop.',
      sourceBadge: 'SiteC',
    },
    {
      name: 'Palace Intrigue',
      genres: ['Drama'],
      tags: ['Yaoi', 'System', 'NTR'],
      summary: 'Schemes inside the imperial court.',
      sourceBadge: 'SiteD',
    },
    {
      name: 'Starlight Express',
      genres: ['Sci-Fi'],
      summary: 'A quiet BL romance aboard a sleeper train with a system guide.',
      sourceBadge: 'SiteE',
    },
  ];

  it('flattens title, genres, tags, categories, keywords, summary, and description', () => {
    const hay = flattenNovelSearchHaystack({
      name: 'TitleHere',
      genres: ['GenreOne'],
      tags: ['TagOne'],
      categories: ['CatOne'],
      keywords: ['KwOne'],
      summary: 'SummaryOne',
      description: 'DescOne',
      sourceBadge: 'BadgeOne',
    });

    expect(hay).toContain('titlehere');
    expect(hay).toContain('genreone');
    expect(hay).toContain('tagone');
    expect(hay).toContain('catone');
    expect(hay).toContain('kwone');
    expect(hay).toContain('summaryone');
    expect(hay).toContain('descone');
    expect(hay).toContain('badgeone');
  });

  it('uses word boundaries for short 1-2 char terms like BL', () => {
    expect(matchesBrowseTerm('genres: bl, fantasy', 'BL')).toBe(true);
    expect(matchesBrowseTerm('[bl]/yaoi', 'BL')).toBe(true);
    expect(matchesBrowseTerm('black blade able blood table', 'BL')).toBe(false);
  });

  it('evaluates grouped boolean queries with quotes, OR, AND, NOT, and -term', () => {
    const matcher = compileBrowseMatcher({
      query: '(BL OR yaoi OR "shounen ai") AND system -harem -ntr',
    });
    const matchedNames = novels
      .filter(n => matcher.matches(flattenNovelSearchHaystack(n)))
      .map(n => n.name);

    expect(matcher.hadSyntaxFallback).toBe(false);
    expect(matchedNames).toEqual([
      'Transmigrated as a System Host',
      'Warm Winter Tea',
      'Starlight Express',
    ]);
  });

  it('supports case-insensitive operators, pipe OR, and implicit AND', () => {
    const matcher = compileBrowseMatcher({
      query: '(bl | yaoi) system not ntr',
    });
    const matchedNames = novels
      .filter(n => matcher.matches(flattenNovelSearchHaystack(n)))
      .map(n => n.name);

    expect(matchedNames).toEqual([
      'Transmigrated as a System Host',
      'Starlight Express',
    ]);
  });

  it('handles negated quoted phrases via -"phrase"', () => {
    const matcher = compileBrowseMatcher({
      query: 'system -"shounen ai" -ntr -harem',
    });
    const matchedNames = novels
      .filter(n => matcher.matches(flattenNovelSearchHaystack(n)))
      .map(n => n.name);

    expect(matchedNames).toEqual([
      'Transmigrated as a System Host',
      'Starlight Express',
    ]);
  });

  it('combines main boolean query with quick Include and Exclude chips', () => {
    const matcher = compileBrowseMatcher({
      query: 'BL OR yaoi OR "shounen ai"',
      includeChips: ['system'],
      excludeChips: ['ntr'],
    });
    const matchedNames = novels
      .filter(n => matcher.matches(flattenNovelSearchHaystack(n)))
      .map(n => n.name);

    expect(matchedNames).toEqual([
      'Transmigrated as a System Host',
      'Warm Winter Tea',
      'Starlight Express',
    ]);
  });

  it('recovers gracefully from malformed queries without throwing', () => {
    const malformed = [
      'BLorYaoi',
      '(BL OR yaoi',
      'BL)',
      '()',
      'NOT',
      'BL OR',
      'AND yaoi',
      '---',
      '"shounen ai',
      'BL ||| yaoi',
      '((()))',
    ];

    for (const q of malformed) {
      expect(() => parseBrowseQuery(q)).not.toThrow();
      const matcher = compileBrowseMatcher({ query: q });
      expect(() => matcher.matches('bl yaoi system')).not.toThrow();
    }

    expect(
      compileBrowseMatcher({ query: '(BL OR yaoi' }).hadSyntaxFallback,
    ).toBe(true);
    expect(
      compileBrowseMatcher({ query: '(BL OR yaoi' }).matches('genre: yaoi'),
    ).toBe(true);
    expect(
      compileBrowseMatcher({ query: 'BLorYaoi' }).matches('bloryaoi'),
    ).toBe(true);
  });

  it('applies unified flattened-field filtering in applyClientSideBrowseFilters', () => {
    const result = applyClientSideBrowseFilters(
      [
        {
          id: '1',
          name: 'Alpha',
          path: '/1',
          pluginId: 'p1',
          sourceName: 'S1',
          tags: ['BL'],
          summary: 'A system adventure.',
        },
        {
          id: '2',
          name: 'Beta',
          path: '/2',
          pluginId: 'p2',
          sourceName: 'S2',
          genres: ['BL'],
          keywords: ['System', 'Harem'],
        },
      ],
      {
        query: '(BL OR "shounen ai") AND system',
        excludeTags: ['harem'],
        sort: 'A–Z',
      },
    );

    expect(result.map(item => item.name)).toEqual(['Alpha']);
  });
});
