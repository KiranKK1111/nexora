/**
 * The Notes mode: everything in a lesson that is read rather than done.
 *
 * This file decides what the sections are and renders what is inside each one,
 * at build time. `NoteCards` lays them out as cards and opens one at a time; it
 * is the only part that ships JavaScript.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Concept } from '@nexora/curriculum-schema';
import { CheckIcon, ClockIcon, SparkIcon } from '@/features/shell/icons';
import { Inline, RichText } from '@/lib/RichText';
import { DepthTabs } from './LessonClient';
import { NoteCards, type NoteSection } from './NoteCards';

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="rich">
      {items.map((item, i) => (
        <li key={i}>
          <Inline text={item} />
        </li>
      ))}
    </ul>
  );
}

export interface LinkRef {
  title: string;
  href: string;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function NotesPanel({ concept, prerequisites, related }: { concept: Concept; prerequisites: LinkRef[]; related: LinkRef[] }) {
  const sections: NoteSection[] = [];

  const explanation: NoteSection | null = concept.explain
    ? {
        id: 'explanation',
        title: 'The explanation',
        meta: 'At three depths: beginner, intermediate, advanced',
        hue: 'blue',
        mark: '3',
        content: <DepthTabs beginner={<RichText text={concept.explain.beginner} />} intermediate={<RichText text={concept.explain.intermediate} />} advanced={<RichText text={concept.explain.advanced} />} />,
      }
    : null;

  const why: NoteSection | null = concept.why
    ? {
        id: 'why',
        title: 'Why it exists',
        meta: concept.analogy ? 'The reason, and a picture to hold on to' : 'The reason behind it',
        hue: 'violet',
        mark: <SparkIcon size={18} />,
        content: (
          <>
            <RichText text={concept.why} />
            {concept.analogy && (
              <div className="mt-5 rounded-2xl bg-surface-2 p-5">
                <div className="text-[14px] font-semibold text-tone-violet">A picture to hold on to</div>
                <RichText text={concept.analogy} className="mt-2" />
              </div>
            )}
          </>
        ),
      }
    : null;

  const mistakes: NoteSection | null = concept.mistakes?.length
    ? {
        id: 'mistakes',
        title: 'Common mistakes',
        meta: `${count(concept.mistakes.length, 'mistake')}, each with its fix`,
        hue: 'rose',
        mark: String(concept.mistakes.length),
        content: (
          <div className="grid gap-5">
            {concept.mistakes.map((m, i) => (
              <div key={i}>
                <h3 className="text-[16px] font-semibold">
                  <Inline text={m.title} />
                </h3>
                <RichText text={m.detail} className="mt-1 !text-[15.5px]" />
                {m.fix && (
                  <p className="mt-2 text-[15px] text-ink-2">
                    <span className="font-semibold text-tone-green">Fix. </span>
                    <Inline text={m.fix} />
                  </p>
                )}
              </div>
            ))}
          </div>
        ),
      }
    : null;

  const practices: NoteSection | null = concept.bestPractices?.length
    ? { id: 'practices', title: 'Best practices', meta: count(concept.bestPractices.length, 'practice'), hue: 'green', mark: String(concept.bestPractices.length), content: <Bullets items={concept.bestPractices} /> }
    : null;

  const uses = concept.useCases ?? [];
  const avoid = concept.avoidWhen ?? [];
  const when: NoteSection | null =
    uses.length || avoid.length
      ? {
          id: 'when',
          title: avoid.length ? 'When to use it, and when not' : 'Where it is used',
          meta: avoid.length ? `${count(uses.length, 'reason')} for, ${avoid.length} against` : count(uses.length, 'place'),
          hue: 'cyan',
          mark: String(uses.length + avoid.length),
          content: (
            <>
              {uses.length > 0 && (
                <>
                  {avoid.length > 0 && <div className="mb-1.5 text-[14px] font-semibold text-tone-green">Use it when</div>}
                  <Bullets items={uses} />
                </>
              )}
              {avoid.length > 0 && (
                <>
                  <div className={`mb-1.5 text-[14px] font-semibold text-tone-rose ${uses.length ? 'mt-5' : ''}`}>Leave it out when</div>
                  <Bullets items={avoid} />
                </>
              )}
            </>
          ),
        }
      : null;

  const running: NoteSection | null =
    concept.performance || concept.security
      ? {
          id: 'running',
          title: concept.performance && concept.security ? 'Performance and security' : concept.performance ? 'Performance' : 'Security',
          meta: 'What it costs to run, and what to guard',
          hue: 'orange',
          mark: <ClockIcon size={18} />,
          content: (
            <>
              {concept.performance && (
                <>
                  <div className="text-[14px] font-semibold text-tone-amber">Performance</div>
                  <RichText text={concept.performance} className="mt-1.5" />
                </>
              )}
              {concept.security && (
                <>
                  <div className={`text-[14px] font-semibold text-tone-rose ${concept.performance ? 'mt-5' : ''}`}>Security</div>
                  <RichText text={concept.security} className="mt-1.5" />
                </>
              )}
            </>
          ),
        }
      : null;

  const comparison: NoteSection | null = concept.comparison
    ? {
        id: 'comparison',
        title: concept.comparison.title,
        meta: `${count(concept.comparison.columns.length - 1, 'option')} compared on ${count(concept.comparison.rows.length, 'point')}`,
        hue: 'teal',
        mark: String(concept.comparison.rows.length),
        wide: true,
        content: (
          <div className="overflow-x-auto rounded-2xl border border-line">
            <table className="w-full min-w-[560px] border-collapse text-left text-[14.5px]">
              <thead>
                <tr className="bg-surface-2">
                  {concept.comparison.columns.map((col, i) => (
                    <th key={i} scope="col" className="border-b border-line px-4 py-3 font-semibold">
                      <Inline text={col} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {concept.comparison.rows.map((row, r) => (
                  <tr key={r} className="border-b border-line last:border-0">
                    {row.map((cell, c) =>
                      c === 0 ? (
                        <th key={c} scope="row" className="px-4 py-3 align-top font-semibold">
                          <Inline text={cell} />
                        </th>
                      ) : (
                        <td key={c} className="px-4 py-3 align-top text-ink-2">
                          <Inline text={cell} />
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      }
    : null;

  const tradeoffs: NoteSection | null = concept.tradeoffs
    ? {
        id: 'tradeoffs',
        title: 'What you gain, what it costs',
        meta: `${count(concept.tradeoffs.gains.length, 'gain')}, ${count(concept.tradeoffs.costs.length, 'cost')}`,
        hue: 'lime',
        mark: String(concept.tradeoffs.gains.length + concept.tradeoffs.costs.length),
        wide: true,
        content: (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-surface-2 p-5">
              <div className="text-[14px] font-semibold text-tone-green">You gain</div>
              <div className="mt-2">
                <Bullets items={concept.tradeoffs.gains} />
              </div>
            </div>
            <div className="rounded-2xl bg-surface-2 p-5">
              <div className="text-[14px] font-semibold text-tone-amber">It costs</div>
              <div className="mt-2">
                <Bullets items={concept.tradeoffs.costs} />
              </div>
            </div>
          </div>
        ),
      }
    : null;

  const interview: NoteSection | null = concept.interview?.length
    ? {
        id: 'interview',
        title: 'Interview questions',
        meta: `${count(concept.interview.length, 'question')}, answered`,
        hue: 'pink',
        mark: String(concept.interview.length),
        content: (
          <div className="grid gap-5">
            {concept.interview.map((qa, i) => (
              <div key={i}>
                <h3 className="text-[16px] font-semibold">
                  <Inline text={qa.q} />
                </h3>
                <RichText text={qa.a} className="mt-1 !text-[15.5px]" />
              </div>
            ))}
          </div>
        ),
      }
    : null;

  const references = concept.references ?? [];
  const links = prerequisites.length + related.length + references.length;
  const goals: NoteSection = {
    id: 'goals',
    title: 'Goals, links and references',
    meta: links ? `${count(concept.objectives.length, 'goal')}, ${count(links, 'link')}` : count(concept.objectives.length, 'goal'),
    hue: 'violet',
    mark: <CheckIcon size={18} />,
    content: (
      <div className={links ? 'grid gap-6 sm:grid-cols-2' : ''}>
        <div>
          <div className="text-[14px] font-semibold text-muted">After this lesson you can</div>
          <div className="mt-2">
            <Bullets items={concept.objectives} />
          </div>
        </div>
        {links > 0 && (
          <div className="grid content-start gap-5 text-[15px]">
            {prerequisites.length > 0 && <LinkList title="Learn first" links={prerequisites} />}
            {related.length > 0 && <LinkList title="Related" links={related} />}
            {references.length > 0 && (
              <div>
                <div className="text-[14px] font-semibold text-muted">References</div>
                <ul className="mt-2 grid gap-1.5">
                  {references.map((ref) => (
                    <li key={ref.url}>
                      <a href={ref.url} target="_blank" rel="noreferrer noopener" className="text-accent underline-offset-4 hover:underline">
                        {ref.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    ),
  };

  // A lesson that weighs approaches against each other leads with the comparison and the trade-offs.
  const order = concept.tradeoffs ? [comparison, tradeoffs, when, explanation, why, mistakes, practices, running, interview, goals] : [explanation, why, mistakes, practices, when, running, comparison, interview, goals];
  for (const s of order) if (s) sections.push(s);

  return <NoteCards sections={sections} />;
}

function LinkList({ title, links }: { title: string; links: LinkRef[] }) {
  return (
    <div>
      <div className="text-[14px] font-semibold text-muted">{title}</div>
      <ul className="mt-2 grid gap-1.5">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className="text-accent underline-offset-4 hover:underline">
              {link.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
