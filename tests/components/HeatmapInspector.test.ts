import { fireEvent, render, screen, within } from '@testing-library/svelte';
import type { CellMastery, SpeedBand } from '$lib/progress';
import HeatmapInspector from '../../src/components/HeatmapInspector.svelte';

function makeCell(overrides: Partial<CellMastery> = {}): CellMastery {
  return {
    position: { stringNumber: 6, fret: 3 },
    tier: 'familiar',
    isDue: false,
    findTier: 'familiar',
    nameTier: 'unseen',
    accuracy: 0.9,
    ewmaResponseMs: 1_100,
    reps: 4,
    ...overrides,
  };
}

describe('HeatmapInspector', () => {
  it('renders all 4 filters, emits exact IDs, and toggles chapter scope pill', async () => {
    const onChangeFilter = vi.fn();
    const onClearChapterScope = vi.fn();
    render(HeatmapInspector, {
      filter: 'combined',
      selectedCell: null,
      notation: 'english',
      scopedChapterTitle: 'Low E String (6th)',
      onChangeFilter,
      onClearChapterScope,
    });

    const group = screen.getByRole('group', { name: 'Heatmap skill filter' });
    expect(
      within(group).getByRole('button', { name: 'Combined' }),
    ).toHaveAttribute('aria-pressed', 'true');

    await fireEvent.click(within(group).getByRole('button', { name: 'Find' }));
    expect(onChangeFilter).toHaveBeenCalledWith('find-fret');
    await fireEvent.click(within(group).getByRole('button', { name: 'Name' }));
    expect(onChangeFilter).toHaveBeenCalledWith('name-note');
    await fireEvent.click(within(group).getByRole('button', { name: 'Speed' }));
    expect(onChangeFilter).toHaveBeenCalledWith('speed');
    await fireEvent.click(
      within(group).getByRole('button', { name: 'Combined' }),
    );
    expect(onChangeFilter).toHaveBeenCalledWith('combined');

    await fireEvent.click(
      screen.getByRole('button', { name: 'Show all frets on heatmap' }),
    );
    expect(onClearChapterScope).toHaveBeenCalledOnce();
    expect(
      within(group).getByRole('button', { name: 'Combined' }),
    ).toHaveFocus();

    const details = screen.getByRole('region', {
      name: 'Fret mastery details',
    });
    expect(details).not.toHaveAttribute('aria-live');
    const liveStatus = document.querySelector('[data-inspector-status]');
    expect(liveStatus).toHaveAttribute('aria-live', 'polite');
    expect(liveStatus).toHaveAttribute('aria-atomic', 'true');
    expect(liveStatus).toHaveTextContent('Showing all frets on heatmap');
    expect(screen.getByText('Tap any fret on the map')).toBeInTheDocument();
  });

  it('stays silent on initial mount (even with a pre-selected cell) and announces labeled updates without dashes', async () => {
    const { container, rerender } = render(HeatmapInspector, {
      filter: 'combined',
      selectedCell: makeCell(),
      notation: 'english',
      scopedChapterTitle: null,
      onChangeFilter: vi.fn(),
      onClearChapterScope: vi.fn(),
    });

    const liveStatus = container.querySelector('[data-inspector-status]');
    expect(liveStatus).toHaveTextContent('');

    // Selecting an unseen cell omits raw em-dashes and speaks labeled tiers.
    await rerender({
      selectedCell: makeCell({
        position: { stringNumber: 5, fret: 2 },
        tier: 'unseen',
        findTier: 'unseen',
        nameTier: 'unseen',
        accuracy: null,
        ewmaResponseMs: null,
        reps: 0,
      }),
    });
    expect(liveStatus).toHaveTextContent('B');
    expect(liveStatus).toHaveTextContent('5th string · Fret 2');
    expect(liveStatus).toHaveTextContent('Find: Unseen');
    expect(liveStatus).toHaveTextContent('Name: Unseen');
    expect(liveStatus?.textContent).not.toContain('—');

    // Switching to Speed announces human-readable speed band label.
    await rerender({ filter: 'speed' });
    expect(liveStatus).toHaveTextContent('No timing yet');

    await rerender({
      selectedCell: makeCell({ ewmaResponseMs: 1_100 }),
    });
    expect(liveStatus).toHaveTextContent('Crisp');
    expect(liveStatus).toHaveTextContent('1.1 s');
    expect(liveStatus?.textContent).not.toContain('< 1.3 s');

    // Clearing selection clears the live region silently; filter switches with null selection stay empty.
    await rerender({ selectedCell: null });
    expect(liveStatus).toHaveTextContent('');
    await rerender({ filter: 'find-fret' });
    expect(liveStatus).toHaveTextContent('');
  });

  it('switches between mastery and speed legends (both with Due swatch)', async () => {
    const { container, rerender } = render(HeatmapInspector, {
      filter: 'combined',
      selectedCell: makeCell(),
      notation: 'english',
      scopedChapterTitle: null,
      onChangeFilter: vi.fn(),
      onClearChapterScope: vi.fn(),
    });

    const masteryLegend = screen.getByRole('list', { name: 'Mastery legend' });
    expect(within(masteryLegend).getAllByRole('listitem')).toHaveLength(6);
    expect(masteryLegend.querySelector('.swatch-due')).not.toBeNull();
    expect(container.querySelector('.speed-pill')).toBeNull();
    expect(screen.getByText('Needs Name')).toBeInTheDocument();

    await rerender({ filter: 'speed' });
    expect(
      screen.queryByRole('list', { name: 'Mastery legend' }),
    ).not.toBeInTheDocument();
    const speedLegend = screen.getByRole('list', {
      name: 'Recall speed legend',
    });
    expect(within(speedLegend).getAllByRole('listitem')).toHaveLength(6);
    expect(speedLegend.querySelector('.swatch-due')).not.toBeNull();
    expect(
      Array.from(speedLegend.querySelectorAll('.swatch[data-speed]')).map(
        (el) => el.getAttribute('data-speed'),
      ),
    ).toEqual(['none', 'crisp', 'steady', 'hesitant', 'slow']);
    // Imbalance pill is suppressed outside Combined filter.
    expect(screen.queryByText('Needs Name')).not.toBeInTheDocument();
  });

  it.each<[number | null, SpeedBand, string]>([
    [null, 'none', 'No data'],
    [1_100, 'crisp', '< 1.3 s'],
    [1_500, 'steady', '1.3–2.0 s'],
    [2_200, 'hesitant', '2.0–2.5 s'],
    [2_800, 'slow', '> 2.5 s'],
  ])(
    'renders speed pill for ewmaResponseMs=%s as band=%s (%s)',
    (ewmaResponseMs, expectedBand, expectedText) => {
      const { container } = render(HeatmapInspector, {
        filter: 'speed',
        selectedCell: makeCell({
          ewmaResponseMs,
          isDue: true,
        }),
        notation: 'english',
        scopedChapterTitle: null,
        onChangeFilter: vi.fn(),
        onClearChapterScope: vi.fn(),
      });

      const pill = container.querySelector('.speed-pill');
      expect(pill).toHaveAttribute('data-speed', expectedBand);
      expect(pill).toHaveTextContent(expectedText);
      expect(screen.getByText('Due', { selector: '.due-pill' })).toBeVisible();
    },
  );
});
