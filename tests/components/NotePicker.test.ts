import { fireEvent, render, screen } from '@testing-library/svelte';
import NotePicker from '../../src/components/NotePicker.svelte';

describe('NotePicker', () => {
  it('renders 12 chromatic keys with combined enharmonic names in English and Solfège', async () => {
    const onPick = vi.fn();
    const { rerender } = render(NotePicker, {
      notation: 'english',
      onPick,
    });

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(12);
    expect(screen.getByRole('button', { name: 'G# / A♭' })).toBeInTheDocument();

    await rerender({ notation: 'solfege', onPick });
    expect(
      screen.getByRole('button', { name: 'Sol# / La♭' }),
    ).toBeInTheDocument();
  });

  it('emits pitch class on click and disables wrong guesses', async () => {
    const onPick = vi.fn();
    render(NotePicker, {
      notation: 'english',
      correctPitchClass: 4,
      wrongPitchClasses: [8],
      onPick,
    });

    expect(screen.getByRole('button', { name: 'G# / A♭' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'E' })).toHaveAttribute(
      'data-state',
      'correct',
    );

    await fireEvent.click(screen.getByRole('button', { name: 'C' }));
    expect(onPick).toHaveBeenCalledWith(0);
  });

  it('highlights revealedPitchClass with correct > revealed > wrong > idle precedence', () => {
    render(NotePicker, {
      notation: 'english',
      correctPitchClass: 4,
      revealedPitchClass: 7,
      wrongPitchClasses: [0, 4, 7],
      disabled: true,
      onPick: vi.fn(),
    });

    expect(screen.getByRole('button', { name: 'E' })).toHaveAttribute(
      'data-state',
      'correct',
    );
    expect(screen.getByRole('button', { name: 'G' })).toHaveAttribute(
      'data-state',
      'revealed',
    );
    expect(screen.getByRole('button', { name: 'C' })).toHaveAttribute(
      'data-state',
      'wrong',
    );
    expect(screen.getByRole('button', { name: 'D' })).toHaveAttribute(
      'data-state',
      'idle',
    );
    for (const btn of screen.getAllByRole('button')) {
      expect(btn).toBeDisabled();
    }
  });
});
