import { fireEvent, render, screen } from '@testing-library/svelte';
import { formatVersion } from '$lib/meta';
import App from '../../src/App.svelte';

describe('App', () => {
  it('renders Fretdot header, mode switcher, audio controls, and fretboard', () => {
    render(App);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Fretdot' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(formatVersion(__APP_VERSION__)),
    ).toBeInTheDocument();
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

  it('persists preferences via Settings dialog and resets defaults', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.0);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      const dialog = screen.getByRole('dialog', { name: 'Settings' });
      expect(dialog).toBeVisible();

      await fireEvent.click(
        screen.getByRole('button', { name: /Solfège \(Do, Re, Mi\)/ }),
      );
      await fireEvent.change(screen.getByLabelText('From fret'), {
        target: { value: '5' },
      });
      await fireEvent.change(screen.getByLabelText('To fret'), {
        target: { value: '5' },
      });
      await fireEvent.click(screen.getByRole('button', { name: 'Tone' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Sound on' }));

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:prefs:v1') ?? '{}',
      );
      expect(stored.notation).toBe('solfege');
      expect(stored.drillConfig.minFret).toBe(5);
      expect(stored.drillConfig.maxFret).toBe(5);
      expect(stored.muted).toBe(true);

      // Prompt regenerated in new 5-5 range (6th string fret 5 = A = La)
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('Find La on the 6th string');

      await fireEvent.click(
        screen.getByRole('button', { name: 'Reset defaults' }),
      );
      expect(window.localStorage.getItem('fretdot:prefs:v1')).toBeNull();
      expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    } finally {
      spy.mockRestore();
    }
  });

  it('switches UI to es-MX while keeping Letter notation default and updates active prompts live', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Español (MX)' }),
      );

      expect(document.documentElement.lang).toBe('es-MX');
      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:prefs:v1') ?? '{}',
      );
      expect(stored.locale).toBe('es-MX');
      expect(stored.notation).toBe('english');

      expect(screen.getByRole('dialog', { name: 'Ajustes' })).toBeVisible();
      await fireEvent.click(
        screen.getByRole('button', { name: 'Cerrar ajustes' }),
      );

      expect(
        screen.getByRole('button', { name: 'Explorar' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Buscar' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(
        screen.getByRole('button', { name: 'Nombrar' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Cuerda' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tono' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'C, D, E' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      expect(
        screen.getByRole('region', { name: 'Ejercicio de práctica' }),
      ).toHaveTextContent('Encuentra G en la Cuerda 6');

      await fireEvent.click(
        screen.getByRole('button', { name: 'Cuerda 6, traste 3' }),
      );
      expect(
        screen.getByRole('region', { name: 'Ejercicio de práctica' }),
      ).toHaveTextContent('¡Correcto!');

      await fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Restablecer' }),
      );
      expect(document.documentElement.lang).toBe('en-US');
      expect(screen.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    } finally {
      spy.mockRestore();
    }
  });

  it('detects guitar pitch in Find mode via AnalyserNode fallback, stops tracks, and disables Mic in Name mode', async () => {
    const mathSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    const origMediaDevices = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices',
    );
    const origAudioContext = Object.getOwnPropertyDescriptor(
      globalThis,
      'AudioContext',
    );
    const origRaf = globalThis.requestAnimationFrame;
    const origCancelRaf = globalThis.cancelAnimationFrame;

    let nowMs = 0;
    const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const trackStop = vi.fn();
    const rafCallbacks: FrameRequestCallback[] = [];
    let rafId = 1;
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafId++;
    });
    globalThis.cancelAnimationFrame = vi.fn(() => {
      rafCallbacks.length = 0;
    });

    const mockStream = {
      getAudioTracks: () => [
        {
          stop: trackStop,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        },
      ],
    } as unknown as MediaStream;

    const getUserMedia = vi.fn(async () => mockStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const mockSampleRate = 44_100;
    class MockAudioContext {
      sampleRate = mockSampleRate;
      state: AudioContextState = 'running';
      destination = {};
      resume = vi.fn(async () => {});
      close = vi.fn(async () => {
        this.state = 'closed';
      });
      createGain = vi.fn(() => ({
        gain: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      }));
      createBuffer = vi.fn(() => ({ copyToChannel: vi.fn() }));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
      }));
      createMediaStreamSource = vi.fn(() => ({
        connect: vi.fn(),
        disconnect: vi.fn(),
      }));
      createAnalyser = vi.fn(() => ({
        fftSize: 2048,
        smoothingTimeConstant: 0,
        disconnect: vi.fn(),
        getFloatTimeDomainData(target: Float32Array) {
          // 98.0 Hz = G2 (String 6, fret 3).
          for (let i = 0; i < target.length; i += 1) {
            target[i] =
              0.5 * Math.sin((2 * Math.PI * 98.0 * i) / mockSampleRate);
          }
        },
      }));
    }

    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    });

    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('Find G on the 6th string');

      await fireEvent.click(
        screen.getByRole('button', { name: 'Enable guitar microphone' }),
      );
      await vi.waitFor(() => {
        expect(
          screen.getByRole('region', { name: 'Guitar microphone' }),
        ).toBeInTheDocument();
        expect(rafCallbacks.length).toBeGreaterThan(0);
      });

      // Step through 3 frames spanning 240 ms so PitchStabilizer commits G2.
      for (const t of [0, 110, 240]) {
        nowMs = t;
        const cb = rafCallbacks.shift();
        cb?.(t);
      }

      await vi.waitFor(() => {
        expect(
          screen.getByRole('region', { name: 'Practice prompt' }),
        ).toHaveTextContent('Correct! G · Fret 3');
      });

      await fireEvent.click(
        screen.getByRole('button', { name: 'Stop guitar microphone' }),
      );
      expect(trackStop).toHaveBeenCalled();

      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      expect(
        screen.getByRole('button', {
          name: 'Microphone is available in Explore and Find modes',
        }),
      ).toBeDisabled();
    } finally {
      mathSpy.mockRestore();
      nowSpy.mockRestore();
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancelRaf;
      if (origMediaDevices) {
        Object.defineProperty(navigator, 'mediaDevices', origMediaDevices);
      } else {
        Reflect.deleteProperty(navigator, 'mediaDevices');
      }
      if (origAudioContext) {
        Object.defineProperty(globalThis, 'AudioContext', origAudioContext);
      } else {
        Reflect.deleteProperty(globalThis, 'AudioContext');
      }
    }
  });
});
