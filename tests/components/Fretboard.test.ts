import { fireEvent, render, screen } from '@testing-library/svelte';
import Fretboard from '../../src/components/Fretboard.svelte';
import { getFretRowWeights } from '$lib/music';

describe('Fretboard', () => {
  it('renders 78 interactive buttons for 6 strings across frets 0-12', () => {
    render(Fretboard);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(78);
  });

  it('emits exact string and fret positions on click', async () => {
    const onSelect = vi.fn();
    render(Fretboard, { onSelect });

    await fireEvent.click(
      screen.getByRole('button', { name: 'String 6, fret 4' }),
    );
    expect(onSelect).toHaveBeenCalledWith({ stringNumber: 6, fret: 4 });

    await fireEvent.click(
      screen.getByRole('button', { name: 'String 1, open' }),
    );
    expect(onSelect).toHaveBeenCalledWith({ stringNumber: 1, fret: 0 });
  });

  it('renders markers with labels and sets aria-pressed', () => {
    render(Fretboard, {
      markers: [
        {
          position: { stringNumber: 6, fret: 4 },
          label: 'G#',
          tone: 'accent',
        },
      ],
    });

    const target = screen.getByRole('button', { name: 'String 6, fret 4' });
    expect(target).toHaveAttribute('aria-pressed', 'true');
    expect(target).toHaveTextContent('G#');

    const other = screen.getByRole('button', { name: 'String 6, fret 5' });
    expect(other).toHaveAttribute('aria-pressed', 'false');
  });

  it('disables and ignores taps on non-active strings when activeStrings is set', async () => {
    const onSelect = vi.fn();
    render(Fretboard, { activeStrings: [3], onSelect });

    const inactive = screen.getByRole('button', { name: 'String 4, fret 2' });
    const active = screen.getByRole('button', { name: 'String 3, fret 2' });

    expect(inactive).toBeDisabled();
    expect(active).toBeEnabled();

    await fireEvent.click(inactive);
    expect(onSelect).not.toHaveBeenCalled();

    await fireEvent.click(active);
    expect(onSelect).toHaveBeenCalledWith({ stringNumber: 3, fret: 2 });
  });

  it('disables and ignores taps outside activeFretRange', async () => {
    const onSelect = vi.fn();
    render(Fretboard, { activeFretRange: { min: 5, max: 9 }, onSelect });

    const open = screen.getByRole('button', { name: 'String 6, open' });
    const fret4 = screen.getByRole('button', { name: 'String 6, fret 4' });
    const fret5 = screen.getByRole('button', { name: 'String 6, fret 5' });
    const fret10 = screen.getByRole('button', { name: 'String 6, fret 10' });

    expect(open).toBeDisabled();
    expect(fret4).toBeDisabled();
    expect(fret10).toBeDisabled();
    expect(fret5).toBeEnabled();

    await fireEvent.click(open);
    await fireEvent.click(fret4);
    await fireEvent.click(fret10);
    expect(onSelect).not.toHaveBeenCalled();

    await fireEvent.click(fret5);
    expect(onSelect).toHaveBeenCalledWith({ stringNumber: 6, fret: 5 });
  });

  it('supports roving tabindex and arrow-key navigation skipping disabled cells', async () => {
    const { rerender } = render(Fretboard);
    const buttons = screen.getAllByRole('button');
    expect(
      buttons.filter((button) => button.getAttribute('tabindex') === '0'),
    ).toHaveLength(1);

    const start = screen.getByRole('button', { name: 'String 6, open' });
    start.focus();
    await fireEvent.keyDown(start, { key: 'ArrowDown' });
    expect(
      screen.getByRole('button', { name: 'String 6, fret 1' }),
    ).toHaveFocus();

    await fireEvent.keyDown(
      screen.getByRole('button', { name: 'String 6, fret 1' }),
      { key: 'ArrowRight' },
    );
    expect(
      screen.getByRole('button', { name: 'String 5, fret 1' }),
    ).toHaveFocus();

    await rerender({ activeFretRange: { min: 5, max: 9 } });
    expect(
      screen.getByRole('button', { name: 'String 6, fret 5' }),
    ).toHaveAttribute('tabindex', '0');
  });

  it('renders mastery heatmap cells with tier/due attributes, dimming, selection, and accessible labels', async () => {
    const onSelect = vi.fn();
    render(Fretboard, {
      heatmapCells: [
        {
          position: { stringNumber: 6, fret: 3 },
          tier: 'mastered',
          isDue: true,
          findTier: 'mastered',
          nameTier: 'mastered',
          accuracy: 1,
          ewmaResponseMs: 1200,
          reps: 6,
        },
        {
          position: { stringNumber: 5, fret: 2 },
          tier: 'learning',
          isDue: false,
          findTier: 'learning',
          nameTier: 'unseen',
          accuracy: 0.5,
          ewmaResponseMs: 3200,
          reps: 2,
        },
      ],
      highlightedPositions: [{ stringNumber: 6, fret: 3 }],
      selectedPosition: { stringNumber: 6, fret: 3 },
      onSelect,
    });

    const mastered = screen.getByRole('button', {
      name: 'String 6, fret 3, Mastered, due for review',
    });
    expect(mastered).toHaveAttribute('data-tier', 'mastered');
    expect(mastered).toHaveAttribute('data-due', 'true');
    expect(mastered).toHaveAttribute('data-selected', 'true');
    expect(mastered).toHaveAttribute('data-dimmed', 'false');
    expect(mastered).toHaveAttribute('aria-pressed', 'true');

    const learning = screen.getByRole('button', {
      name: 'String 5, fret 2, Learning',
    });
    expect(learning).toHaveAttribute('data-tier', 'learning');
    expect(learning).toHaveAttribute('data-dimmed', 'true');

    await fireEvent.click(learning);
    expect(onSelect).toHaveBeenCalledWith({ stringNumber: 5, fret: 2 });
  });

  it('renders speed heatmap attributes and accessible latency labels when heatmapView is speed', () => {
    const { container } = render(Fretboard, {
      heatmapView: 'speed',
      heatmapCells: [
        {
          position: { stringNumber: 6, fret: 3 },
          tier: 'mastered',
          isDue: false,
          findTier: 'mastered',
          nameTier: 'mastered',
          accuracy: 1,
          ewmaResponseMs: 1_100,
          reps: 6,
        },
        {
          position: { stringNumber: 5, fret: 2 },
          tier: 'unseen',
          isDue: true,
          findTier: 'unseen',
          nameTier: 'unseen',
          accuracy: null,
          ewmaResponseMs: null,
          reps: 0,
        },
        {
          position: { stringNumber: 4, fret: 5 },
          tier: 'familiar',
          isDue: true,
          findTier: 'familiar',
          nameTier: 'familiar',
          accuracy: 0.9,
          ewmaResponseMs: 1_650,
          reps: 4,
        },
      ],
    });

    const crisp = screen.getByRole('button', {
      name: 'String 6, fret 3, Crisp, 1.1 s',
    });
    expect(crisp).toHaveAttribute('data-speed', 'crisp');
    expect(crisp.querySelector('.heat-dot')).toHaveAttribute(
      'data-speed',
      'crisp',
    );
    expect(crisp.querySelector('.heat-dot')).not.toHaveAttribute('data-tier');

    const none = screen.getByRole('button', {
      name: 'String 5, fret 2, No timing yet, due for review',
    });
    expect(none).toHaveAttribute('data-speed', 'none');
    expect(none.querySelector('.heat-dot')).not.toHaveAttribute('data-tier');

    const steadyDue = screen.getByRole('button', {
      name: 'String 4, fret 5, Steady, 1.7 s, due for review',
    });
    expect(steadyDue).toHaveAttribute('data-speed', 'steady');
    expect(steadyDue).toHaveAttribute('data-due', 'true');
    expect(container.querySelectorAll('.heat-dot[data-tier]')).toHaveLength(0);
  });

  it('combines markers, heatmapCells, selection, and highlighting cleanly and omits data-speed outside speed mode', () => {
    const { container } = render(Fretboard, {
      heatmapView: 'combined',
      heatmapCells: [
        {
          position: { stringNumber: 6, fret: 3 },
          tier: 'familiar',
          isDue: true,
          findTier: 'familiar',
          nameTier: 'familiar',
          accuracy: 1,
          ewmaResponseMs: 1_100,
          reps: 4,
        },
        {
          position: { stringNumber: 6, fret: 5 },
          tier: 'learning',
          isDue: false,
          findTier: 'learning',
          nameTier: 'learning',
          accuracy: 0.5,
          ewmaResponseMs: 2_600,
          reps: 2,
        },
      ],
      markers: [
        {
          position: { stringNumber: 6, fret: 3 },
          label: 'G',
          tone: 'correct',
          ariaLabel: 'Leveled up',
          pressed: false,
        },
      ],
      highlightedPositions: [{ stringNumber: 6, fret: 3 }],
      selectedPosition: { stringNumber: 6, fret: 3 },
    });

    const combinedBtn = screen.getByRole('button', {
      name: 'String 6, fret 3, Familiar, due for review, Leveled up',
    });
    expect(combinedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(combinedBtn).toHaveAttribute('data-selected', 'true');
    expect(combinedBtn).toHaveAttribute('data-due', 'true');
    expect(combinedBtn).toHaveAttribute('data-dimmed', 'false');
    expect(combinedBtn).not.toHaveAttribute('data-speed');
    expect(combinedBtn.querySelector('.marker')).toHaveAttribute(
      'data-tone',
      'correct',
    );
    expect(combinedBtn.querySelector('.heat-dot')).toBeNull();

    const otherBtn = screen.getByRole('button', {
      name: 'String 6, fret 5, Learning',
    });
    expect(otherBtn).toHaveAttribute('aria-pressed', 'false');
    expect(otherBtn).toHaveAttribute('data-dimmed', 'true');
    expect(otherBtn.querySelector('.heat-dot')).toHaveAttribute(
      'data-tier',
      'learning',
    );
    expect(otherBtn.querySelector('.heat-dot')).not.toHaveAttribute(
      'data-speed',
    );
    expect(container.querySelectorAll('[data-speed]')).toHaveLength(0);
  });

  it.each([1, 5, 12, 15, 12.5])(
    'emits one decreasing fr track per rendered fret row (maxFret=%s)',
    (maxFret) => {
      const { container } = render(Fretboard, { maxFret });
      const expectedRows = Number.isInteger(maxFret) ? maxFret : 12;
      const fretboard = screen.getByRole('group', { name: 'Guitar fretboard' });
      const rawTracks = fretboard.style
        .getPropertyValue('--fret-tracks')
        .trim();
      const weights = [
        ...rawTracks.matchAll(
          /minmax\(var\(--fret-min-track\),\s*([\d.]+)fr\)/g,
        ),
      ].map((match) => Number(match[1]));

      expect(weights).toEqual([...getFretRowWeights(expectedRows)]);
      expect(container.querySelectorAll('.fret-row')).toHaveLength(
        expectedRows,
      );
      expect(container.querySelectorAll('.fret-wire')).toHaveLength(
        expectedRows,
      );
      expect(container.querySelectorAll('.rail .fret-num')).toHaveLength(
        expectedRows + 1,
      );
      expect(container.querySelectorAll('.side-rail .side-slot')).toHaveLength(
        expectedRows,
      );
      weights.slice(1).forEach((weight, index) => {
        expect(weight).toBeLessThan(weights[index] ?? 0);
      });
    },
  );

  it('renders side-rail ticks matching the inlay frets', () => {
    const { container } = render(Fretboard);
    // 4 single inlays (3, 5, 7, 9) + a double at 12.
    expect(container.querySelectorAll('.side-tick')).toHaveLength(6);
    expect(container.querySelectorAll('.inlay')).toHaveLength(6);
  });

  it('omits data-pulse when pulse is unset/false and remounts marker when pulseKey changes', async () => {
    const { rerender } = render(Fretboard, {
      markers: [
        { position: { stringNumber: 6, fret: 3 }, label: 'G', tone: 'accent' },
        {
          position: { stringNumber: 6, fret: 5 },
          label: 'A',
          tone: 'preview',
          pulse: false,
        },
        {
          position: { stringNumber: 4, fret: 5 },
          label: '',
          tone: 'octave',
          pulse: true,
          pulseKey: 1,
        },
      ],
    });

    expect(
      screen
        .getByRole('button', { name: 'String 6, fret 3' })
        .querySelector('.marker'),
    ).not.toHaveAttribute('data-pulse');
    expect(
      screen
        .getByRole('button', { name: 'String 6, fret 5' })
        .querySelector('.marker'),
    ).not.toHaveAttribute('data-pulse');

    const firstSpan = screen
      .getByRole('button', { name: 'String 4, fret 5' })
      .querySelector('.marker');
    expect(firstSpan).toHaveAttribute('data-pulse', 'true');

    await rerender({
      markers: [
        {
          position: { stringNumber: 4, fret: 5 },
          label: '',
          tone: 'octave',
          pulse: true,
          pulseKey: 2,
        },
      ],
    });

    const secondSpan = screen
      .getByRole('button', { name: 'String 4, fret 5' })
      .querySelector('.marker');
    expect(secondSpan).toHaveAttribute('data-pulse', 'true');
    expect(secondSpan).not.toBe(firstSpan);
  });

  it('renders active-string band only when activeStrings targets a single string', async () => {
    const { container, rerender } = render(Fretboard, { activeStrings: null });
    expect(container.querySelector('.active-string-band')).toBeNull();

    await rerender({ activeStrings: [] });
    expect(container.querySelector('.active-string-band')).toBeNull();

    await rerender({ activeStrings: [6, 5] });
    expect(container.querySelector('.active-string-band')).toBeNull();

    await rerender({ activeStrings: [4] });
    const band = container.querySelector('.active-string-band');
    expect(band).not.toBeNull();
    expect(band).toHaveAttribute('data-string', '4');
    expect(band).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders an aria-hidden SVG cross for wrong markers and label text for revealed markers', () => {
    render(Fretboard, {
      markers: [
        {
          position: { stringNumber: 6, fret: 4 },
          label: 'G#',
          tone: 'wrong',
          ariaLabel: 'G#, Wrong',
          pressed: false,
        },
        {
          position: { stringNumber: 6, fret: 3 },
          label: 'G',
          tone: 'revealed',
          ariaLabel: 'G, Target',
          pressed: false,
        },
      ],
    });

    const wrongBtn = screen.getByRole('button', {
      name: 'String 6, fret 4, G#, Wrong',
    });
    expect(wrongBtn).toHaveAttribute('aria-pressed', 'false');
    const wrongMarker = wrongBtn.querySelector('.marker');
    expect(wrongMarker).toHaveAttribute('data-tone', 'wrong');
    expect(wrongMarker?.textContent?.trim()).toBe('');
    const cross = wrongMarker?.querySelector('svg.marker-cross');
    expect(cross).not.toBeNull();
    expect(cross).toHaveAttribute('aria-hidden', 'true');

    const targetBtn = screen.getByRole('button', {
      name: 'String 6, fret 3, G, Target',
    });
    expect(targetBtn).toHaveAttribute('aria-pressed', 'false');
    const targetMarker = targetBtn.querySelector('.marker');
    expect(targetMarker).toHaveAttribute('data-tone', 'revealed');
    expect(targetMarker).toHaveTextContent('G');
    expect(targetMarker?.querySelector('svg.marker-cross')).toBeNull();
  });
});
