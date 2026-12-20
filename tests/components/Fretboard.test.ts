import { fireEvent, render, screen } from '@testing-library/svelte';
import Fretboard from '../../src/components/Fretboard.svelte';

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
});
