import { DEFAULT_CURRICULUM_TRACK } from './curriculum';
import type {
  ChapterDefinition,
  ChapterProgressSummary,
  CurriculumTrack,
  SessionSummary,
} from './types';

/**
 * The single action offered by a session summary's primary button. The label
 * and the behavior are both derived from this value so they cannot drift.
 */
export type SummaryPrimaryAction =
  | { readonly kind: 'next-chapter'; readonly chapter: ChapterDefinition }
  | { readonly kind: 'retry-test-out'; readonly chapter: ChapterDefinition }
  | { readonly kind: 'practice-chapter'; readonly chapter: ChapterDefinition }
  | { readonly kind: 'weak-spots' }
  | { readonly kind: 'tune-up' }
  | { readonly kind: 'none' };

export interface ResolveSummaryActionOptions {
  readonly summary: SessionSummary;
  readonly chapter: ChapterDefinition | null;
  readonly trackProgress: readonly ChapterProgressSummary[];
  readonly weakSpotCount: number;
  readonly track?: CurriculumTrack;
}

export function resolveSummaryNextChapter(
  options: Omit<ResolveSummaryActionOptions, 'weakSpotCount'>,
): ChapterDefinition | null {
  const {
    summary,
    chapter,
    trackProgress,
    track = DEFAULT_CURRICULUM_TRACK,
  } = options;
  if (summary.testOutPassed === false) {
    return null;
  }
  const findChapter = (id: string): ChapterDefinition | null =>
    track.chapters.find((item) => item.id === id) ?? null;

  const nextUnlockedId = summary.unlockedChapterIds.find(
    (id) => id !== chapter?.id,
  );
  if (nextUnlockedId) {
    const unlocked = findChapter(nextUnlockedId);
    if (unlocked) {
      return unlocked;
    }
  }

  if (!chapter) {
    return null;
  }
  const candidate = track.chapters.find(
    (item) => item.order === chapter.order + 1,
  );
  if (!candidate) {
    return null;
  }
  const candidateSummary = trackProgress.find(
    (item) => item.chapter.id === candidate.id,
  );
  return candidateSummary?.unlocked || summary.testOutPassed === true
    ? candidate
    : null;
}

export function resolveSummaryPrimaryAction(
  options: ResolveSummaryActionOptions,
): SummaryPrimaryAction {
  const { summary, chapter, weakSpotCount } = options;

  if (summary.kind === 'test-out' && summary.testOutPassed === false) {
    return chapter ? { kind: 'retry-test-out', chapter } : { kind: 'none' };
  }

  if (summary.kind === 'tune-up') {
    if (summary.unlockedChapterIds.length > 0) {
      const nextChapter = resolveSummaryNextChapter(options);
      if (nextChapter) {
        return { kind: 'next-chapter', chapter: nextChapter };
      }
    }
    return { kind: 'tune-up' };
  }

  const nextChapter = resolveSummaryNextChapter(options);
  if (nextChapter) {
    return { kind: 'next-chapter', chapter: nextChapter };
  }

  if (chapter && summary.kind !== 'weak-spots') {
    return { kind: 'practice-chapter', chapter };
  }

  if (weakSpotCount > 0) {
    return { kind: 'weak-spots' };
  }

  return { kind: 'none' };
}
