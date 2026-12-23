import { fireEvent, render, screen } from '@testing-library/svelte';
import { getNoteAt } from '$lib/music';
import NoteReadout from '../../src/components/NoteReadout.svelte';

describe('NoteReadout', () => {
  it('keeps the same persistent aria-live node across empty and selected states', async () => {
    const onReplay = vi.fn();
    const onClear = vi.fn();
    const { container, rerender } = render(NoteReadout, {
      selectedNote: null,
      notation: 'english',
      onReplay,
      onClear,
    });

    const liveMain = container.querySelector('.readout-main');
    expect(liveMain).toHaveAttribute('aria-live', 'polite');
    expect(liveMain).toHaveAttribute('aria-atomic', 'true');
    expect(liveMain).toHaveTextContent('Tap any open string or fret');

    const note = getNoteAt(6, 4);
    await rerender({ selectedNote: note });
    expect(container.querySelector('.readout-main')).toBe(liveMain);
    expect(liveMain).toHaveTextContent('G# / A♭');
    expect(liveMain).toHaveTextContent('6th string · Fret 4');

    await fireEvent.click(screen.getByRole('button', { name: 'Replay note' }));
    expect(onReplay).toHaveBeenCalledOnce();

    await fireEvent.click(
      screen.getByRole('button', { name: 'Clear selected note' }),
    );
    expect(onClear).toHaveBeenCalledOnce();

    await rerender({ selectedNote: null });
    expect(container.querySelector('.readout-main')).toBe(liveMain);
    expect(liveMain).toHaveTextContent('Tap any open string or fret');

    await rerender({ selectedNote: getNoteAt(1, 0) });
    expect(container.querySelector('.readout-main')).toBe(liveMain);
    expect(liveMain).toHaveTextContent('E');
  });
});
