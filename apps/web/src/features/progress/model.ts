/**
 * Learning-progress rules. Pure functions with no storage and no UI, so the
 * same rules can later run on a server when accounts and sync arrive.
 *
 * A concept is never "mastered" because its page was opened. Mastery means the
 * learner did everything the lesson offers: stepped through the visualization,
 * practised the exercise and passed the checkpoint.
 */

export type ProgressStatus = 'not-started' | 'started' | 'in-progress' | 'practiced' | 'assessed' | 'mastered' | 'needs-revision';

export interface ConceptProgress {
  visitedAt?: number;
  /** Highest walkthrough step reached (1-based count of steps seen). */
  stepsSeen?: number;
  walkthroughDone?: boolean;
  practiced?: boolean;
  checkpoint?: { correct: number; total: number; passedAt?: number };
  masteredAt?: number;
  /** Spaced-repetition state, set once the concept is mastered. */
  review?: { stage: number; dueAt: number };
  bookmarked?: boolean;
  note?: string;
  updatedAt: number;
}

export interface Requirements {
  walkthrough: boolean;
  exercise: boolean;
  checkpoint: boolean;
}

export const STATUS_ORDER: ProgressStatus[] = ['not-started', 'started', 'in-progress', 'practiced', 'assessed', 'mastered', 'needs-revision'];

export const STATUS_LABEL: Record<ProgressStatus, string> = {
  'not-started': 'Not started',
  started: 'Started',
  'in-progress': 'In progress',
  practiced: 'Practised',
  assessed: 'Checkpoint passed',
  mastered: 'Mastered',
  'needs-revision': 'Due for revision',
};

/** A checkpoint is passed when at least 80% of its questions are answered correctly. */
export const CHECKPOINT_PASS_RATIO = 0.8;
export const checkpointPassed = (correct: number, total: number) => total > 0 && correct / total >= CHECKPOINT_PASS_RATIO;

export function meetsRequirements(p: ConceptProgress, req: Requirements): boolean {
  // An outline has nothing to do yet, so it cannot be mastered.
  if (!req.walkthrough && !req.exercise && !req.checkpoint) return false;
  return (!req.walkthrough || Boolean(p.walkthroughDone)) && (!req.exercise || Boolean(p.practiced)) && (!req.checkpoint || Boolean(p.checkpoint?.passedAt));
}

export function deriveStatus(p: ConceptProgress | undefined, req: Requirements, now: number): ProgressStatus {
  if (!p || !p.visitedAt) return 'not-started';
  if (meetsRequirements(p, req)) return p.review && p.review.dueAt <= now ? 'needs-revision' : 'mastered';
  if (p.checkpoint?.passedAt) return 'assessed';
  if (p.practiced) return 'practiced';
  if (p.walkthroughDone || (p.stepsSeen ?? 0) > 1 || p.checkpoint) return 'in-progress';
  return 'started';
}

/* ── spaced repetition ── */

const DAY = 24 * 60 * 60 * 1000;
/** Days until the next review after each successful one. */
export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 16, 35, 80] as const;

export function scheduleFirstReview(now: number): NonNullable<ConceptProgress['review']> {
  return { stage: 0, dueAt: now + REVIEW_INTERVALS_DAYS[0] * DAY };
}

/** A successful review moves one stage out; a failed one starts the ladder again. */
export function scheduleNextReview(review: ConceptProgress['review'], passed: boolean, now: number): NonNullable<ConceptProgress['review']> {
  if (!passed || !review) return scheduleFirstReview(now);
  const stage = Math.min(review.stage + 1, REVIEW_INTERVALS_DAYS.length - 1);
  return { stage, dueAt: now + (REVIEW_INTERVALS_DAYS[stage] as number) * DAY };
}

/* ── events ── */

export type ProgressEvent =
  | { type: 'visit' }
  | { type: 'step'; stepsSeen: number; total: number }
  | { type: 'practice' }
  | { type: 'checkpoint'; correct: number; total: number }
  | { type: 'bookmark'; value: boolean }
  | { type: 'note'; value: string };

/** Applies one learning event. Returns a new record; never mutates. */
export function applyEvent(prev: ConceptProgress | undefined, event: ProgressEvent, req: Requirements, now: number): ConceptProgress {
  const p: ConceptProgress = { ...(prev ?? { updatedAt: now }), visitedAt: prev?.visitedAt ?? now, updatedAt: now };
  const wasMastered = prev ? meetsRequirements(prev, req) : false;

  switch (event.type) {
    case 'visit':
      break;
    case 'step':
      p.stepsSeen = Math.max(p.stepsSeen ?? 0, event.stepsSeen);
      if (event.stepsSeen >= event.total) p.walkthroughDone = true;
      break;
    case 'practice':
      p.practiced = true;
      break;
    case 'checkpoint': {
      const passed = checkpointPassed(event.correct, event.total);
      p.checkpoint = { correct: event.correct, total: event.total, passedAt: passed ? now : p.checkpoint?.passedAt };
      // Re-taking the checkpoint of a mastered concept is a revision session.
      if (wasMastered) p.review = scheduleNextReview(prev?.review, passed, now);
      break;
    }
    case 'bookmark':
      p.bookmarked = event.value;
      break;
    case 'note':
      p.note = event.value.slice(0, 4000);
      break;
  }

  if (!wasMastered && meetsRequirements(p, req)) {
    p.masteredAt = now;
    p.review = scheduleFirstReview(now);
  }
  return p;
}

export interface Tally {
  total: number;
  touched: number;
  mastered: number;
  due: number;
}

export function tally(statuses: ProgressStatus[]): Tally {
  return {
    total: statuses.length,
    touched: statuses.filter((s) => s !== 'not-started').length,
    mastered: statuses.filter((s) => s === 'mastered' || s === 'needs-revision').length,
    due: statuses.filter((s) => s === 'needs-revision').length,
  };
}
