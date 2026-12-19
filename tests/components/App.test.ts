import { render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';

describe('App', () => {
  it('renders the Fretdot heading, tagline, and version badge', () => {
    render(App);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Fretdot' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Learn every note on the guitar fretboard'),
    ).toBeInTheDocument();
    expect(screen.getByText('v0.1.0')).toBeInTheDocument();
    expect(screen.getByText('Offline-ready PWA')).toBeInTheDocument();
  });
});
