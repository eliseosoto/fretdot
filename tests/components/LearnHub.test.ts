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
  it('renders empty neck summary, disables Drill weak spots, and lists all 9 chapters', () => {
    const chapters = getTrackProgress(createEmptyProgressState(), 0);
    render(LearnHub, {
      neckSummary: EMPTY_SUMMARY,
      chapters,
      weakSpotCount: 0,
      selectedChapterId: null,
      onSelectChapterMap: vi.fn(),
      onPracticeChapter: vi.fn(),
      onDrillWeakSpots: vi.fn(),
    });

    expect(
      screen.getByRole('region', { name: 'Fretboard mastery' }),
    ).toHaveTextContent('0/78 frets');
    expect(
      screen.getByRole('button', { name: 'Drill weak spots' }),
    ).toBeDisabled();

    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(9);
    expect(
      screen.getByRole('heading', { name: 'Open Strings & Landmarks' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Full Chromatic Mastery' }),
    ).toBeInTheDocument();
  });

  it('wires Map toggle, Practice chapter, and Drill weak spots callbacks', async () => {
    const onSelectChapterMap = vi.fn();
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
      onSelectChapterMap,
      onPracticeChapter,
      onDrillWeakSpots,
    });

    expect(screen.getByText('6/78 frets')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('2.1 s')).toBeInTheDocument();

    await fireEvent.click(
      screen.getByRole('button', { name: 'Drill weak spots (4)' }),
    );
    expect(onDrillWeakSpots).toHaveBeenCalledOnce();

    const firstCard = screen.getAllByRole('listitem')[0]!;
    await fireEvent.click(
      within(firstCard).getByRole('button', { name: 'Map' }),
    );
    expect(onSelectChapterMap).toHaveBeenCalledWith(
      DEFAULT_CURRICULUM_TRACK.chapters[0]?.id,
    );

    await fireEvent.click(
      within(firstCard).getByRole('button', { name: 'Practice' }),
    );
    expect(onPracticeChapter).toHaveBeenCalledWith(
      DEFAULT_CURRICULUM_TRACK.chapters[0],
    );

    // Second chapter is locked initially.
    const secondCard = screen.getAllByRole('listitem')[1]!;
    expect(
      within(secondCard).getByRole('button', { name: 'Practice' }),
    ).toBeDisabled();

    // Selecting first chapter toggles its Map button to "On map" and clears on click.
    await rerender({
      selectedChapterId: DEFAULT_CURRICULUM_TRACK.chapters[0]?.id ?? null,
    });
    await fireEvent.click(
      within(firstCard).getByRole('button', { name: 'On map' }),
    );
    expect(onSelectChapterMap).toHaveBeenLastCalledWith(null);
  });
});
