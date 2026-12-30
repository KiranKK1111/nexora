import { describe, expect, it } from 'vitest';
import { applyEvent, checkpointPassed, deriveStatus, REVIEW_INTERVALS_DAYS, tally, type ConceptProgress, type Requirements } from '../src/features/progress/model';

const FULL: Requirements = { walkthrough: true, exercise: true, checkpoint: true };
const OUTLINE: Requirements = { walkthrough: false, exercise: false, checkpoint: false };
const DAY = 86_400_000;
const T0 = 1_800_000_000_000;

function play(events: Parameters<typeof applyEvent>[1][], req = FULL, start = T0): ConceptProgress {
  let p: ConceptProgress | undefined;
  events.forEach((e, i) => (p = applyEvent(p, e, req, start + i)));
  return p!;
}

describe('progress status', () => {
  it('is not started until the lesson is opened', () => {
    expect(deriveStatus(undefined, FULL, T0)).toBe('not-started');
  });

  it('does not treat opening the page as mastery', () => {
    const p = play([{ type: 'visit' }]);
    expect(deriveStatus(p, FULL, T0)).toBe('started');
    expect(p.masteredAt).toBeUndefined();
  });

  it('moves through the stages as the learner does the work', () => {
    let p = play([{ type: 'visit' }, { type: 'step', stepsSeen: 3, total: 9 }]);
    expect(deriveStatus(p, FULL, T0)).toBe('in-progress');
    p = applyEvent(p, { type: 'practice' }, FULL, T0);
    expect(deriveStatus(p, FULL, T0)).toBe('practiced');
    p = applyEvent(p, { type: 'checkpoint', correct: 3, total: 3 }, FULL, T0);
    expect(deriveStatus(p, FULL, T0)).toBe('assessed');
    p = applyEvent(p, { type: 'step', stepsSeen: 9, total: 9 }, FULL, T0);
    expect(deriveStatus(p, FULL, T0)).toBe('mastered');
    expect(p.masteredAt).toBe(T0);
  });

  it('requires 80% on the checkpoint', () => {
    expect(checkpointPassed(4, 5)).toBe(true);
    expect(checkpointPassed(3, 4)).toBe(false);
    expect(checkpointPassed(0, 0)).toBe(false);
    const p = play([{ type: 'visit' }, { type: 'checkpoint', correct: 1, total: 3 }]);
    expect(p.checkpoint?.passedAt).toBeUndefined();
    expect(deriveStatus(p, FULL, T0)).toBe('in-progress');
  });

  it('only asks for what the lesson actually has', () => {
    const guide: Requirements = { walkthrough: false, exercise: true, checkpoint: true };
    const p = play([{ type: 'visit' }, { type: 'practice' }, { type: 'checkpoint', correct: 2, total: 2 }], guide);
    expect(deriveStatus(p, guide, T0)).toBe('mastered');
  });

  it('can never master an outline', () => {
    const p = play([{ type: 'visit' }, { type: 'practice' }], OUTLINE);
    expect(deriveStatus(p, OUTLINE, T0)).toBe('practiced');
    expect(p.masteredAt).toBeUndefined();
  });

  it('keeps a pass when a later attempt fails', () => {
    const p = play([{ type: 'visit' }, { type: 'checkpoint', correct: 3, total: 3 }, { type: 'checkpoint', correct: 0, total: 3 }]);
    expect(p.checkpoint?.passedAt).toBeDefined();
  });
});

describe('spaced repetition', () => {
  const mastered = () => play([{ type: 'visit' }, { type: 'step', stepsSeen: 4, total: 4 }, { type: 'practice' }, { type: 'checkpoint', correct: 2, total: 2 }]);

  it('schedules the first review a day after mastery', () => {
    const p = mastered();
    expect(p.review?.stage).toBe(0);
    expect(p.review!.dueAt - p.masteredAt!).toBe(REVIEW_INTERVALS_DAYS[0] * DAY);
    expect(deriveStatus(p, FULL, p.review!.dueAt - 1)).toBe('mastered');
    expect(deriveStatus(p, FULL, p.review!.dueAt)).toBe('needs-revision');
  });

  it('pushes the next review out after a successful revision and resets after a failed one', () => {
    const p = mastered();
    const later = p.review!.dueAt + 5;
    const passed = applyEvent(p, { type: 'checkpoint', correct: 2, total: 2 }, FULL, later);
    expect(passed.review).toEqual({ stage: 1, dueAt: later + REVIEW_INTERVALS_DAYS[1] * DAY });
    expect(deriveStatus(passed, FULL, later)).toBe('mastered');
    const failed = applyEvent(passed, { type: 'checkpoint', correct: 0, total: 2 }, FULL, later + 1);
    expect(failed.review?.stage).toBe(0);
  });
});

describe('bookmarks, notes and tallies', () => {
  it('stores a bookmark and a bounded note without touching status', () => {
    const p = play([{ type: 'visit' }, { type: 'bookmark', value: true }, { type: 'note', value: 'x'.repeat(5000) }]);
    expect(p.bookmarked).toBe(true);
    expect(p.note).toHaveLength(4000);
    expect(deriveStatus(p, FULL, T0)).toBe('started');
  });

  it('never mutates the previous record', () => {
    const before = play([{ type: 'visit' }]);
    const copy = structuredClone(before);
    applyEvent(before, { type: 'practice' }, FULL, T0 + 10);
    expect(before).toEqual(copy);
  });

  it('counts touched, mastered and due concepts', () => {
    expect(tally(['not-started', 'started', 'mastered', 'needs-revision', 'assessed'])).toEqual({ total: 5, touched: 4, mastered: 2, due: 1 });
  });
});
