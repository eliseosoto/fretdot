import { fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';

describe('App', () => {
  it('renders Fretdot header, mode switcher, audio controls, and fretboard', () => {
    render(App);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Fretdot' }),
    ).toBeInTheDocument();
    expect(screen.getByText('v0.1.0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Explore' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Find' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Name' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Pluck' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Tap any open string or fret')).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'Guitar fretboard' }),
    ).toBeInTheDocument();
  });

  it('updates note readout, marker, and replay/clear controls in Explore mode', async () => {
    render(App);

    await fireEvent.click(
      screen.getByRole('button', { name: 'String 6, fret 4' }),
    );
    expect(screen.getByText('G# / A♭')).toBeInTheDocument();
    expect(screen.getByText('6th string · Fret 4')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Replay note' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'String 6, fret 4' }),
    ).toHaveTextContent('G#');

    await fireEvent.click(screen.getByRole('button', { name: 'Tone' }));
    expect(screen.getByRole('button', { name: 'Tone' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await fireEvent.click(screen.getByRole('button', { name: 'Mute sound' }));
    expect(
      screen.getByRole('button', { name: 'Unmute sound' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Replay note' })).toBeDisabled();

    await fireEvent.click(screen.getByRole('button', { name: 'Solfège' }));
    expect(screen.getByText('Sol# / La♭')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'String 6, fret 4' }),
    ).toHaveTextContent('Sol#');

    await fireEvent.click(
      screen.getByRole('button', { name: 'String 1, open' }),
    );
    expect(screen.getAllByText('Mi').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('1st string · Open')).toBeInTheDocument();
  });

  it('runs Find and Name drill flows with deterministic Math.random', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      // Switch to Find the fret (0.05 * 78 = index 3 -> String 6, fret 3 = G)
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('Find G on the 6th string');

      // Other strings are disabled and ignored (no feedback / no score impact)
      const otherStringBtn = screen.getByRole('button', {
        name: 'String 5, fret 3',
      });
      expect(otherStringBtn).toBeDisabled();
      await fireEvent.click(otherStringBtn);
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).not.toHaveTextContent('try again');
      expect(screen.getByText('0/0')).toBeInTheDocument();

      // Wrong tap on string 6 fret 4 -> shows feedback
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 4' }),
      );
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('try again');

      // Right tap on string 6 fret 3 -> marks correct and increments completed count (0/1 because missed first try)
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('Correct!');
      expect(screen.getByText('0/1')).toBeInTheDocument();

      // Switch to Name the note (0.05 * 78 = index 3 -> String 6, fret 3 = G)
      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('Name note: 6th string · Fret 3');
      expect(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      ).toHaveTextContent('?');

      // Wrong pick disables button
      await fireEvent.click(screen.getByRole('button', { name: 'C' }));
      expect(screen.getByRole('button', { name: 'C' })).toBeDisabled();

      // Right pick reveals note name
      await fireEvent.click(screen.getByRole('button', { name: 'G' }));
      expect(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      ).toHaveTextContent('G');
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('Correct! G');
    } finally {
      spy.mockRestore();
    }
  });
});
