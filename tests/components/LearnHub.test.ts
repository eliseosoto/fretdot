import { fireEvent, render, screen, within } from '@testing-library/svelte';
import {
  DEFAULT_CURRICULUM_TRACK,
  createEmptyProgressState,
  getTrackProgress,
  type NeckMasterySummary,
} from '$lib/progress';
import LearnHub from '../../src/components/LearnHub.svelte';

const EMPTY_SUMMARY: NeckMasterySummary = {
  unseen: 78,
  learning: 0,
  familiar: 0,
  fluent: 0,
  mastered: 0,
  dueCount: 0,
  practicedCount: 0,
  totalCells: 78,
  overallAccuracy: null,
  medianResponseMs: null,
};

describe('LearnHub', () => {
  it('renders empty neck summary, disables Drill weak spots, and lists all 11 chapters', () => {
    const chapters = getTrackProgress(createEmptyProgressState(), 0);
    render(LearnHub, {
      neckSummary: EMPTY_SUMMARY,
      chapters,
      weakSpotCount: 0,
      selectedChapterId: null,
      sessionFocus: 'both',
      sessionOrder: 'auto',
      onChangeSessionFocus: vi.fn(),
      onChangeSessionOrder: vi.fn(),
      onSelectChapterMap: vi.fn(),
      onOpenLesson: vi.fn(),
      onTestOutChapter: vi.fn(),
      onPracticeChapter: vi.fn(),
      onDrillWeakSpots: vi.fn(),
    });

    expect(
      screen.getByRole('region', { name: 'Fretboard mastery' }),
    ).toHaveTextContent('0/78 frets');
    expect(
      screen.getByRole('button', { name: 'Drill weak spots' }),
    ).toBeDisabled();

    const focusGroup = screen.getByRole('group', {
      name: 'Session skill focus',
    });
    expect(
      within(focusGroup).getByRole('button', { name: 'Both' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(focusGroup).getByRole('button', { name: 'Find' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(focusGroup).getByRole('button', { name: 'Name' }),
    ).toHaveAttribute('aria-pressed', 'false');

    const orderGroup = screen.getByRole('group', { name: 'Session order' });
    expect(
      within(orderGroup).getByRole('button', { name: 'Auto' }),
    ).toHaveAttribute('aria-pressed', 'true');

    const pathRegion = screen.getByRole('region', { name: 'Fretboard path' });
    const list = within(pathRegion).getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(11);
    expect(
      screen.getByRole('heading', { name: 'Open Strings & 12th Fret' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Full Chromatic Mastery' }),
    ).toBeInTheDocument();
  });

  it('wires session focus, order, Lesson, Test out, Map toggle, Practice, and Drill weak spots callbacks', async () => {
    const onChangeSessionFocus = vi.fn();
    const onChangeSessionOrder = vi.fn();
    const onSelectChapterMap = vi.fn();
    const onOpenLesson = vi.fn();
    const onTestOutChapter = vi.fn();
    const onPracticeChapter = vi.fn();
    const onDrillWeakSpots = vi.fn();
    const chapters = getTrackProgress(createEmptyProgressState(), 0);

    const { rerender } = render(LearnHub, {
      neckSummary: {
        ...EMPTY_SUMMARY,
        unseen: 72,
        learning: 4,
        familiar: 2,
        dueCount: 3,
        practicedCount: 6,
        overallAccuracy: 0.75,
        medianResponseMs: 2100,
      },
      chapters,
      weakSpotCount: 4,
      selectedChapterId: null,
      sessionFocus: 'both',
      sessionOrder: 'auto',
      onChangeSessionFocus,
      onChangeSessionOrder,
      onSelectChapterMap,
      onOpenLesson,
      onTestOutChapter,
      onPracticeChapter,
      onDrillWeakSpots,
    });

    expect(screen.getByText('6/78 frets')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('2.1 s')).toBeInTheDocument();

    const orderGroup = screen.getByRole('group', { name: 'Session order' });
    await fireEvent.click(
      within(orderGroup).getByRole('button', { name: 'Mixed' }),
    );
    expect(onChangeSessionOrder).toHaveBeenCalledWith('interleaved');

    const focusGroup = screen.getByRole('group', {
      name: 'Session skill focus',
    });
    await fireEvent.click(
      within(focusGroup).getByRole('button', { name: 'Find' }),
    );
    expect(onChangeSessionFocus).toHaveBeenCalledWith('find-fret');

    await rerender({ sessionFocus: 'find-fret' });
    expect(
      screen.queryByRole('group', { name: 'Session order' }),
    ).not.toBeInTheDocument();
    await rerender({ sessionFocus: 'both' });

    await fireEvent.click(
      screen.getByRole('button', { name: 'Drill weak spots (4)' }),
    );
    expect(onDrillWeakSpots).toHaveBeenCalledOnce();

    const pathRegion = screen.getByRole('region', { name: 'Fretboard path' });
    const firstCard = within(pathRegion).getAllByRole('listitem')[0]!;
    await fireEvent.click(
      within(firstCard).getByRole('button', { name: 'Map' }),
    );
    expect(onSelectChapterMap).toHaveBeenCalledWith(
      DEFAULT_CURRICULUM_TRACK.chapters[0]?.id,
    );

    await fireEvent.click(
      within(firstCard).getByRole('button', { name: 'Lesson' }),
    );
    expect(onOpenLesson).toHaveBeenCalledWith(
      DEFAULT_CURRICULUM_TRACK.chapters[0],
    );

    await fireEvent.click(
      within(firstCard).getByRole('button', { name: 'Practice' }),
    );
    expect(onPracticeChapter).toHaveBeenCalledWith(
      DEFAULT_CURRICULUM_TRACK.chapters[0],
    );

    // Second chapter is locked initially and offers an enabled Test out button.
    const secondCard = within(pathRegion).getAllByRole('listitem')[1]!;
    expect(
      within(secondCard).queryByRole('button', { name: 'Practice' }),
    ).not.toBeInTheDocument();
    const testOutBtn = within(secondCard).getByRole('button', {
      name: 'Test out',
    });
    expect(testOutBtn).toBeEnabled();
    await fireEvent.click(testOutBtn);
    expect(onTestOutChapter).toHaveBeenCalledWith(
      DEFAULT_CURRICULUM_TRACK.chapters[1],
    );

    // Selecting first chapter toggles its Map button to "On map" and clears on click.
    await rerender({
      selectedChapterId: DEFAULT_CURRICULUM_TRACK.chapters[0]?.id ?? null,
    });
    await fireEvent.click(
      within(firstCard).getByRole('button', { name: 'On map' }),
    );
    expect(onSelectChapterMap).toHaveBeenLastCalledWith(null);
  });

  it('renders Today Tune-Up, 28-day rolling rhythm grid, and 6 craft milestones', async () => {
    const onStartTuneUp = vi.fn();
    const chapters = getTrackProgress(createEmptyProgressState(), 0);
    const days = Array.from({ length: 28 }, (_, idx) => ({
      dateKey: `2026-12-${String(idx + 1).padStart(2, '0')}`,
      count: idx === 27 ? 12 : idx % 5 === 0 ? 4 : 0,
      level: (idx === 27 ? 2 : idx % 5 === 0 ? 1 : 0) as 0 | 1 | 2 | 3,
      isToday: idx === 27,
    }));

    const { container } = render(LearnHub, {
      neckSummary: EMPTY_SUMMARY,
      chapters,
      weakSpotCount: 0,
      selectedChapterId: null,
      sessionFocus: 'both',
      tuneUpPlan: {
        totalPrompts: 16,
        dueCount: 4,
        chapterCount: 6,
        sweepCount: 6,
        activeChapter: DEFAULT_CURRICULUM_TRACK.chapters[0]!,
        duePositions: [],
        sweepAccidentalFilter: 'natural',
        sweepPattern: 'one-note',
        sweepDirection: 'ascending',
        pathComplete: false,
      },
      rollingRhythm: {
        days,
        activeDaysLast7: 2,
        activeDaysLast28: 6,
        practicedToday: true,
      },
      craftMilestones: [
        { id: 'open-anchors', earned: true, current: 24, total: 24 },
        { id: 'bass-sub-1500', earned: false, current: 3, total: 23 },
        { id: 'b-string-fluent', earned: false, current: 0, total: 8 },
        { id: 'enharmonic-bilingual', earned: false, current: 0, total: 15 },
        { id: 'full-neck-naturals', earned: false, current: 0, total: 46 },
        { id: 'full-neck-sub-2s', earned: false, current: 0, total: 78 },
      ],
      onStartTuneUp,
      onChangeSessionFocus: vi.fn(),
      onSelectChapterMap: vi.fn(),
      onOpenLesson: vi.fn(),
      onTestOutChapter: vi.fn(),
      onPracticeChapter: vi.fn(),
      onDrillWeakSpots: vi.fn(),
    });

    const tuneUp = screen.getByRole('region', { name: "Today's Tune-Up" });
    expect(tuneUp).toHaveTextContent('~3 min');
    expect(tuneUp).toHaveTextContent('16 prompts');
    expect(tuneUp).toHaveTextContent(
      '4 due · 6-string sweep · 6 from Open Strings & 12th Fret',
    );
    await fireEvent.click(
      within(tuneUp).getByRole('button', { name: 'Start tune-up' }),
    );
    expect(onStartTuneUp).toHaveBeenCalledOnce();

    const rhythm = screen.getByRole('region', { name: 'Practice rhythm' });
    expect(rhythm).toHaveTextContent('2 days in the last 7');
    expect(rhythm).toHaveTextContent('6 days in 28');
    expect(
      within(rhythm).getByRole('img', {
        name: '4-week practice calendar: practiced today',
      }),
    ).toBeInTheDocument();
    const rhythmDots = Array.from(container.querySelectorAll('.rhythm-dot'));
    expect(rhythmDots).toHaveLength(28);
    expect(rhythmDots[27]).toHaveAttribute('data-level', '2');
    expect(rhythmDots[27]).toHaveAttribute('data-today', 'true');
    expect(rhythmDots[0]).toHaveAttribute('data-level', '1');
    expect(rhythmDots[0]).toHaveAttribute('data-today', 'false');
    expect(rhythmDots[1]).toHaveAttribute('data-level', '0');
    for (const dot of rhythmDots) {
      expect(dot).not.toHaveAttribute('title');
    }

    const milestones = screen.getByRole('region', { name: 'Craft milestones' });
    expect(milestones).toHaveTextContent('1/6');
    const milestoneItems = within(milestones).getAllByRole('listitem');
    expect(milestoneItems).toHaveLength(6);
    expect(milestoneItems[0]).toHaveAttribute('data-earned', 'true');
    expect(milestoneItems[0]).toHaveTextContent('Open anchors');
    expect(milestoneItems[0]).toHaveTextContent('Earned');
    expect(milestoneItems[1]).toHaveAttribute('data-earned', 'false');
    expect(milestoneItems[1]).not.toHaveTextContent('Earned');
    expect(milestones).toHaveTextContent('Sharps & flats');
    expect(milestones).toHaveTextContent('Full neck < 2 s');
    expect(
      within(
        screen.getByRole('region', { name: 'Fretboard path' }),
      ).getAllByRole('listitem'),
    ).toHaveLength(11);
  });

  it('shows maintenance neck review breakdown when pathComplete, omits studio cards when props absent, and focuses top heading on return', async () => {
    const chapters = getTrackProgress(createEmptyProgressState(), 0);
    const { rerender, unmount } = render(LearnHub, {
      neckSummary: EMPTY_SUMMARY,
      chapters,
      weakSpotCount: 0,
      selectedChapterId: null,
      sessionFocus: 'both',
      focusHeadingOnMount: true,
      onChangeSessionFocus: vi.fn(),
      onSelectChapterMap: vi.fn(),
      onOpenLesson: vi.fn(),
      onTestOutChapter: vi.fn(),
      onPracticeChapter: vi.fn(),
      onDrillWeakSpots: vi.fn(),
    });

    expect(
      screen.getByRole('heading', { name: 'Fretboard mastery' }),
    ).toHaveFocus();
    expect(
      screen.queryByRole('region', { name: "Today's Tune-Up" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Practice rhythm' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Craft milestones' }),
    ).not.toBeInTheDocument();

    await rerender({
      tuneUpPlan: {
        totalPrompts: 14,
        dueCount: 3,
        chapterCount: 5,
        sweepCount: 6,
        activeChapter: null,
        duePositions: [],
        sweepAccidentalFilter: 'all',
        sweepPattern: 'circle-of-fourths',
        sweepDirection: 'descending',
        pathComplete: true,
      },
      onStartTuneUp: vi.fn(),
    });
    const tuneUp = screen.getByRole('region', { name: "Today's Tune-Up" });
    expect(tuneUp).toHaveTextContent('3 due · 6-string sweep · 5 neck review');
    unmount();

    const days = Array.from({ length: 28 }, (_, idx) => ({
      dateKey: `2026-12-${String(idx + 1).padStart(2, '0')}`,
      count: 0,
      level: 0 as const,
      isToday: idx === 27,
    }));
    render(LearnHub, {
      neckSummary: EMPTY_SUMMARY,
      chapters,
      weakSpotCount: 0,
      selectedChapterId: null,
      sessionFocus: 'both',
      focusHeadingOnMount: true,
      tuneUpPlan: {
        totalPrompts: 12,
        dueCount: 0,
        chapterCount: 12,
        sweepCount: 0,
        activeChapter: DEFAULT_CURRICULUM_TRACK.chapters[0]!,
        duePositions: [],
        sweepAccidentalFilter: 'natural',
        sweepPattern: 'one-note',
        sweepDirection: 'ascending',
        pathComplete: false,
      },
      rollingRhythm: {
        days,
        activeDaysLast7: 0,
        activeDaysLast28: 0,
        practicedToday: false,
      },
      onStartTuneUp: vi.fn(),
      onChangeSessionFocus: vi.fn(),
      onSelectChapterMap: vi.fn(),
      onOpenLesson: vi.fn(),
      onTestOutChapter: vi.fn(),
      onPracticeChapter: vi.fn(),
      onDrillWeakSpots: vi.fn(),
    });
    expect(
      screen.getByRole('heading', { name: "Today's Tune-Up" }),
    ).toHaveFocus();
    expect(
      screen.getByRole('img', {
        name: '4-week practice calendar: not practiced yet today',
      }),
    ).toBeInTheDocument();
  });

  it('renders learning progress bar segment, 80% unlock tick, and started/remaining hint on active chapters', async () => {
    const baseChapters = getTrackProgress(createEmptyProgressState(), 0);
    const chaptersStarted = baseChapters.map((item, idx) =>
      idx === 0 ? { ...item, learningCount: 10, familiarCount: 0 } : item,
    );
    const { rerender } = render(LearnHub, {
      neckSummary: EMPTY_SUMMARY,
      chapters: chaptersStarted,
      weakSpotCount: 0,
      selectedChapterId: null,
      sessionFocus: 'both',
      onChangeSessionFocus: vi.fn(),
      onSelectChapterMap: vi.fn(),
      onOpenLesson: vi.fn(),
      onTestOutChapter: vi.fn(),
      onPracticeChapter: vi.fn(),
      onDrillWeakSpots: vi.fn(),
    });

    const firstCard = screen
      .getByRole('region', { name: 'Fretboard path' })
      .querySelectorAll('.chapter-card')[0]!;
    expect(
      Number.parseFloat(
        (firstCard.querySelector('.meter-learning') as HTMLElement).style.width,
      ),
    ).toBeCloseTo((10 / 12) * 100, 3);
    expect(firstCard.querySelector('.meter-tick')).not.toBeNull();
    expect(
      within(firstCard as HTMLElement).getByText(
        '10 started · 10 more familiar unlock next',
      ),
    ).toBeInTheDocument();

    const chaptersMixed = baseChapters.map((item, idx) =>
      idx === 0 ? { ...item, learningCount: 6, familiarCount: 6 } : item,
    );
    await rerender({ chapters: chaptersMixed });
    expect(
      (firstCard.querySelector('.meter-learning') as HTMLElement).style.width,
    ).toBe('100%');
    expect(
      (firstCard.querySelector('.meter-familiar') as HTMLElement).style.width,
    ).toBe('50%');
    expect(
      within(firstCard as HTMLElement).getByText(
        '6 learning · 4 more familiar unlock next',
      ),
    ).toBeInTheDocument();
  });

  it('hides 80% unlock tick and unlock hint when dependent chapter is already unlocked or on final chapter', () => {
    const baseChapters = getTrackProgress(createEmptyProgressState(), 0);
    const chapters = baseChapters.map((item, idx) => {
      // Ch 1 available with learning/familiar progress, but Ch 2 already unlocked (Test-Out or sticky unlock).
      if (idx === 0) {
        return {
          ...item,
          unlocked: true,
          status: 'available' as const,
          learningCount: 4,
          familiarCount: 2,
        };
      }
      if (idx === 1) {
        return { ...item, unlocked: true, status: 'available' as const };
      }
      // Final chapter (full-chromatic) available with learning/familiar progress and no dependent chapter.
      if (idx === baseChapters.length - 1) {
        return {
          ...item,
          unlocked: true,
          status: 'available' as const,
          learningCount: 5,
          familiarCount: 10,
        };
      }
      return item;
    });

    render(LearnHub, {
      neckSummary: EMPTY_SUMMARY,
      chapters,
      weakSpotCount: 0,
      selectedChapterId: null,
      sessionFocus: 'both',
      onChangeSessionFocus: vi.fn(),
      onSelectChapterMap: vi.fn(),
      onOpenLesson: vi.fn(),
      onTestOutChapter: vi.fn(),
      onPracticeChapter: vi.fn(),
      onDrillWeakSpots: vi.fn(),
    });

    const cards = screen
      .getByRole('region', { name: 'Fretboard path' })
      .querySelectorAll('.chapter-card');
    const firstCard = cards[0]!;
    expect(firstCard.querySelector('.meter-tick')).toBeNull();
    expect(
      within(firstCard as HTMLElement).getByText('4 learning'),
    ).toBeInTheDocument();
    expect(
      within(firstCard as HTMLElement).queryByText(/unlock next/),
    ).not.toBeInTheDocument();

    const finalCard = cards[cards.length - 1]!;
    expect(finalCard.querySelector('.meter-tick')).toBeNull();
    expect(
      within(finalCard as HTMLElement).getByText('5 learning'),
    ).toBeInTheDocument();
    expect(
      within(finalCard as HTMLElement).queryByText(/unlock next/),
    ).not.toBeInTheDocument();

    // Zero-width tier spans are omitted (no meter-fluent or meter-mastered when count is 0).
    expect(firstCard.querySelector('.meter-fluent')).toBeNull();
    expect(firstCard.querySelector('.meter-mastered')).toBeNull();
  });
});
