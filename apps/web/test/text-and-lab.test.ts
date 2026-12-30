import { describe, expect, it } from 'vitest';
import { outputMatches } from '../src/features/lab/handoff';
import { parseBlocks } from '../src/lib/RichText';
import { formatMinutes, routes } from '../src/lib/routes';

describe('lesson text parsing', () => {
  it('splits paragraphs and bullet lists', () => {
    expect(parseBlocks('First line\ncontinues.\n\n- one\n- two\n  wrapped\n\nLast.')).toEqual([
      { type: 'p', text: 'First line continues.' },
      { type: 'ul', items: ['one', 'two wrapped'] },
      { type: 'p', text: 'Last.' },
    ]);
  });

  it('handles a list that directly follows a paragraph', () => {
    expect(parseBlocks('Intro:\n- a\n- b')).toEqual([
      { type: 'p', text: 'Intro:' },
      { type: 'ul', items: ['a', 'b'] },
    ]);
  });
});

describe('exercise output check', () => {
  it('ignores trailing whitespace and line-ending style', () => {
    expect(outputMatches('a  \r\nb\r\n\r\n', 'a\nb\n')).toBe(true);
  });
  it('still notices real differences', () => {
    expect(outputMatches('a\nB\n', 'a\nb\n')).toBe(false);
    expect(outputMatches(' a\n', 'a\n')).toBe(false);
    expect(outputMatches('a\n\nb\n', 'a\nb\n')).toBe(false);
  });
});

describe('routes', () => {
  it('builds trailing-slash URLs that match the static export', () => {
    expect(routes.concept('java', '07-collections-generics', 'arraylist')).toBe('/learn/java/07-collections-generics/arraylist/');
    expect(routes.phase('java', '01-java-foundations')).toBe('/learn/java/01-java-foundations/');
  });
  it('formats study time', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(90)).toBe('1.5 h');
    expect(formatMinutes(6000)).toBe('100 h');
  });
});
