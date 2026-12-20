import { fireEvent, render, screen } from '@testing-library/svelte';
import type { PitchDetection } from '$lib/audio';
import MicPanel from '../../src/components/MicPanel.svelte';
import { setLocalePreference } from '../../src/state/i18n.svelte';

const G2_DETECTION: PitchDetection = {
  frequencyHz: 98.0,
  clarity: 0.96,
  rms: 0.14,
  midiFloat: 43.02,
  nearestMidi: 43,
  pitchClass: 7,
  octave: 2,
  cents: 2,
};

describe('MicPanel', () => {
  it('renders starting state and listening idle prompt with unison hint', async () => {
    const onStop = vi.fn();
    const { rerender } = render(MicPanel, {
      status: 'starting',
      errorCode: null,
      detection: null,
      holdProgress: 0,
      rms: 0,
      gated: false,
      notation: 'english',
      showUnisonHint: true,
      onStop,
      onRetry: vi.fn(),
    });

    expect(screen.getByText('Starting microphone…')).toBeInTheDocument();

    await rerender({
      status: 'listening',
      errorCode: null,
      detection: null,
      holdProgress: 0,
      rms: 0.01,
      gated: false,
      notation: 'english',
      showUnisonHint: true,
      onStop,
      onRetry: vi.fn(),
    });

    expect(screen.getByText('Play a note on your guitar')).toBeInTheDocument();
    expect(screen.getByText(/unisons share frequency/i)).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('renders detected note, octave, cents readout, and playback pause state', async () => {
    const { rerender } = render(MicPanel, {
      status: 'listening',
      errorCode: null,
      detection: G2_DETECTION,
      holdProgress: 0.6,
      rms: 0.14,
      gated: false,
      notation: 'english',
      showUnisonHint: false,
      onStop: vi.fn(),
      onRetry: vi.fn(),
    });

    expect(screen.getByText('G')).toBeInTheDocument();
    expect(screen.getByText('Octave 2')).toBeInTheDocument();
    expect(screen.getByText('In tune')).toBeInTheDocument();

    await rerender({
      status: 'listening',
      errorCode: null,
      detection: { ...G2_DETECTION, cents: -18 },
      holdProgress: 0,
      rms: 0.12,
      gated: false,
      notation: 'solfege',
      showUnisonHint: false,
      onStop: vi.fn(),
      onRetry: vi.fn(),
    });
    expect(screen.getByText('Sol')).toBeInTheDocument();
    expect(screen.getByText('-18¢')).toBeInTheDocument();

    await rerender({
      status: 'listening',
      errorCode: null,
      detection: null,
      holdProgress: 0,
      rms: 0,
      gated: true,
      notation: 'english',
      showUnisonHint: false,
      onStop: vi.fn(),
      onRetry: vi.fn(),
    });
    expect(
      screen.getByText('Listening paused during playback'),
    ).toBeInTheDocument();
  });

  it('renders role="alert" error banner with Retry and Stop actions and supports es-MX', async () => {
    setLocalePreference('es-MX');
    const onRetry = vi.fn();
    const onStop = vi.fn();

    render(MicPanel, {
      status: 'error',
      errorCode: 'permission-denied',
      detection: null,
      holdProgress: 0,
      rms: 0,
      gated: false,
      notation: 'english',
      showUnisonHint: false,
      onStop,
      onRetry,
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Se denegó el acceso al micrófono',
    );
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledOnce();
    await fireEvent.click(screen.getByRole('button', { name: 'Detener' }));
    expect(onStop).toHaveBeenCalledOnce();
  });
});
