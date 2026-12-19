import { fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';

describe('App', () => {
  it('renders Fretdot header, version pill, placeholder readout, and fretboard', () => {
    render(App);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Fretdot' }),
    ).toBeInTheDocument();
    expect(screen.getByText('v0.1.0')).toBeInTheDocument();
    expect(screen.getByText('Tap any open string or fret')).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'Guitar fretboard' }),
    ).toBeInTheDocument();
  });

  it('updates note readout and marker when tapping frets and switching to Solfège', async () => {
    render(App);

    await fireEvent.click(
      screen.getByRole('button', { name: 'String 6, fret 4' }),
    );
    expect(screen.getByText('G# / A♭')).toBeInTheDocument();
    expect(screen.getByText('6th string · Fret 4')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'String 6, fret 4' }),
    ).toHaveTextContent('G#');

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
});
