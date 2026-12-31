import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { formatVersion } from '$lib/meta';
import { getNoteAt, type GuitarStringNumber } from '$lib/music';
import App from '../../src/App.svelte';

const NATURAL_LABELS: Record<number, string> = {
  0: 'C',
  2: 'D',
  4: 'E',
  5: 'F',
  7: 'G',
  9: 'A',
  11: 'B',
};

function findFretButtonName(targetLabel: string, stringNumber: number): string {
  const s = stringNumber as GuitarStringNumber;
  for (let fret = 0; fret <= 12; fret += 1) {
    if (NATURAL_LABELS[getNoteAt(s, fret).pitchClass] === targetLabel) {
      return fret === 0 ? `String ${s}, open` : `String ${s}, fret ${fret}`;
    }
  }
  throw new Error(`No fret found for ${targetLabel} on string ${s}`);
}

async function answerGuidedPrompt(correct: boolean): Promise<void> {
  const region = screen.getByRole('region', { name: 'Practice prompt' });
  const text = region.textContent ?? '';
  const findMatch = /Find ([A-G]) on the (\d)(?:st|nd|rd|th) string/.exec(text);
  if (findMatch) {
    const [, label, strRaw] = findMatch;
    const s = Number(strRaw) as GuitarStringNumber;
    if (correct) {
      await fireEvent.click(
        screen.getByRole('button', { name: findFretButtonName(label!, s) }),
      );
      return;
    }
    const wrongFret =
      NATURAL_LABELS[getNoteAt(s, 1).pitchClass] === label ? 2 : 1;
    await fireEvent.click(
      screen.getByRole('button', { name: `String ${s}, fret ${wrongFret}` }),
    );
    await fireEvent.click(
      screen.getByRole('button', { name: findFretButtonName(label!, s) }),
    );
    return;
  }

  const nameMatch =
    /Name note: (\d)(?:st|nd|rd|th) string · (Open|Fret (\d+))/.exec(text);
  if (nameMatch) {
    const [, strRaw, , fretRaw] = nameMatch;
    const s = Number(strRaw) as GuitarStringNumber;
    const fret = fretRaw ? Number(fretRaw) : 0;
    const targetLabel = NATURAL_LABELS[getNoteAt(s, fret).pitchClass]!;
    if (correct) {
      await fireEvent.click(screen.getByRole('button', { name: targetLabel }));
      return;
    }
    const wrongLabel = targetLabel === 'C' ? 'D' : 'C';
    await fireEvent.click(screen.getByRole('button', { name: wrongLabel }));
    await fireEvent.click(screen.getByRole('button', { name: targetLabel }));
    return;
  }

  throw new Error(`Unexpected prompt text: ${text}`);
}

function chapterCards(): HTMLElement[] {
  return Array.from(
    screen
      .getByRole('region', { name: 'Fretboard path' })
      .querySelectorAll<HTMLElement>('li.chapter-card'),
  );
}

function chapterStatus(index: number): string | null {
  return (
    chapterCards()
      [index]?.querySelector('.status-badge')
      ?.getAttribute('data-status') ?? null
  );
}

function sessionPill(): string {
  const banner = screen.getByRole('region', { name: 'Guided session' });
  return (
    banner.querySelector('.progress-pill [aria-hidden="true"]')?.textContent ??
    ''
  ).trim();
}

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

    const clearBtn = screen.getByRole('button', {
      name: 'Clear selected note',
    });
    clearBtn.focus();
    await fireEvent.click(clearBtn);
    expect(
      screen.getByRole('button', { name: 'String 1, open' }),
    ).toHaveFocus();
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

  it('silently records first-attempt Find and Name outcomes and preserves progress on Reset defaults', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      // Find mode: 0.05 * 78 -> String 6, fret 3 = G. Miss first, then retry correctly.
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 4' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );

      // Name mode: 0.05 * 78 -> String 6, fret 3 = G. Answer correctly on first attempt.
      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      await fireEvent.click(screen.getByRole('button', { name: 'G' }));

      const beforeReset = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(beforeReset.cards['find-fret:6:3']?.reps).toBe(1);
      expect(beforeReset.cards['find-fret:6:3']?.lapses).toBe(1);
      expect(beforeReset.cards['find-fret:6:3']?.recentOutcomes).toEqual([
        false,
      ]);
      expect(beforeReset.cards['name-note:6:3']?.reps).toBe(1);
      expect(beforeReset.cards['name-note:6:3']?.lapses).toBe(0);
      expect(beforeReset.cards['name-note:6:3']?.recentOutcomes).toEqual([
        true,
      ]);

      // Resetting preferences must not wipe learning progress.
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reset defaults' }),
      );
      const afterReset = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(afterReset).toEqual(beforeReset);
    } finally {
      spy.mockRestore();
    }
  });

  it('resets prompt response timer after closing Settings on an unsolved prompt', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    let now = 1_000;
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      // Wait 6 seconds in Settings, close, then answer in 500ms.
      now += 200;
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      now += 6_000;
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      now += 500;
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(stored.cards['find-fret:6:3']?.ewmaResponseMs).toBe(500);
    } finally {
      randSpy.mockRestore();
      perfSpy.mockRestore();
    }
  });

  it('surfaces Free Play progress in Learn heatmap, switches filters, and clears via Settings confirmation', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      expect(
        screen.getByRole('region', { name: 'Fretboard mastery' }),
      ).toHaveTextContent('1/78 frets');

      // Select practiced cell on the heatmap and inspect it.
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3, Learning' }),
      );
      expect(
        screen.getByRole('region', { name: 'Fret mastery details' }),
      ).toHaveTextContent('6th string · Fret 3');

      // Switching heatmap skill filter to Name shows this cell as Unseen (only Find practiced).
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Heatmap skill filter' }),
        ).getByRole('button', { name: 'Name' }),
      );
      expect(
        screen.getByRole('button', { name: 'String 6, fret 3, Unseen' }),
      ).toBeInTheDocument();

      // Clear learning progress via 2-step Settings confirmation.
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reset progress' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Clear progress' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );

      expect(window.localStorage.getItem('fretdot:progress:v1')).toBeNull();
      expect(
        screen.getByRole('region', { name: 'Fretboard mastery' }),
      ).toHaveTextContent('0/78 frets');
    } finally {
      spy.mockRestore();
    }
  });

  it('advances solved prompt and resets response timer when returning from Learn to Free Play', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    let now = 1_000;
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      // Unsolved prompt: spend 12s in Learn, then answer in 400ms.
      now += 200;
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      now += 12_000;
      await fireEvent.click(screen.getByRole('button', { name: 'Free Play' }));
      now += 400;
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(stored.cards['find-fret:6:3']?.ewmaResponseMs).toBe(400);
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('Correct!');

      // Solved prompt: switch to Learn before auto-advance fires, then return to Free Play.
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Free Play' }));
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).not.toHaveTextContent('Correct!');
    } finally {
      randSpy.mockRestore();
      perfSpy.mockRestore();
    }
  });

  it('keeps LearnHub summary combined across heatmap filters and exposes due count via aria-describedby', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      // Miss String 6 fret 3 in Find mode so it becomes due.
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 4' }),
      );

      const learnTab = screen.getByRole('button', { name: 'Learn' });
      expect(learnTab).toHaveAttribute('aria-describedby', 'learn-due-desc');
      expect(document.getElementById('learn-due-desc')).toHaveTextContent(
        '1 note due for review',
      );

      await fireEvent.click(learnTab);
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Heatmap skill filter' }),
        ).getByRole('button', { name: 'Name' }),
      );
      // Summary card stays combined even when heatmap filter switches to Name.
      expect(
        screen.getByRole('region', { name: 'Fretboard mastery' }),
      ).toHaveTextContent('1/78 frets');
      expect(
        screen.getByRole('button', { name: 'Drill weak spots (1)' }),
      ).toBeEnabled();
    } finally {
      spy.mockRestore();
    }
  });

  it('suppresses background Name prompt audio when closing Settings or changing config on Learn', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    const freqSpy = vi.spyOn(
      await import('$lib/audio').then((m) => m.AudioPlayer.prototype),
      'playFrequency',
    );
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      freqSpy.mockClear();

      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.change(screen.getByLabelText('From fret'), {
        target: { value: '5' },
      });
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      expect(freqSpy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      freqSpy.mockRestore();
    }
  });

  it('opens micro-lesson on first Practice visit, persists seenLessonChapterIds, and runs guided session inside Learn without mutating prefs', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      // Save custom preference: string 5, frets 2-6.
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      for (const s of ['6', '4', '3', '2', '1']) {
        await fireEvent.click(
          screen.getByRole('button', { name: `String ${s}` }),
        );
      }
      await fireEvent.change(screen.getByLabelText('From fret'), {
        target: { value: '2' },
      });
      await fireEvent.change(screen.getByLabelText('To fret'), {
        target: { value: '6' },
      });
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      const savedBefore = window.localStorage.getItem('fretdot:prefs:v1');

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      const ch1Card = screen
        .getByRole('region', { name: 'Fretboard path' })
        .querySelectorAll('li')[0]!;
      await fireEvent.click(
        ch1Card.querySelector('.practice-btn') as HTMLButtonElement,
      );

      // First visit opens micro-lesson before starting the session.
      expect(
        screen.getByRole('region', { name: 'Chapter micro-lesson' }),
      ).toBeInTheDocument();
      expect(window.localStorage.getItem('fretdot:prefs:v1')).toBe(savedBefore);

      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );
      expect(
        screen.getByRole('region', { name: 'Guided session' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Learn' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(window.localStorage.getItem('fretdot:prefs:v1')).toBe(savedBefore);

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(stored.seenLessonChapterIds).toContain('open-octaves');

      // Ending returns cleanly to Learn hub (focus lands on the chapter list).
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );
      expect(
        screen.getByRole('heading', { name: "Today's Tune-Up" }),
      ).toHaveFocus();

      // A second Practice visit skips the already-seen micro-lesson.
      await fireEvent.click(
        chapterCards()[0]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      expect(
        screen.queryByRole('region', { name: 'Chapter micro-lesson' }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole('region', { name: 'Guided session' }),
      ).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      // Free Play keeps the user's saved string-5 config.
      await fireEvent.click(screen.getByRole('button', { name: 'Free Play' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('5th string');
    } finally {
      spy.mockRestore();
    }
  });

  it('completes a 2-block Blocked Chapter 3 Test-Out pass, unlocks Ch 3 and Ch 4, and updates progress', async () => {
    vi.useFakeTimers();
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.15);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(screen.getByRole('group', { name: 'Session order' })).getByRole(
          'button',
          { name: 'Blocked' },
        ),
      );
      const ch3Card = screen
        .getByRole('region', { name: 'Fretboard path' })
        .querySelectorAll('li')[2]!;
      await fireEvent.click(
        ch3Card.querySelector('.testout-btn') as HTMLButtonElement,
      );

      expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
      for (let i = 0; i < 5; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }

      // Block transition card pauses before Block 2 and auto-focuses Continue.
      const continueBtn = screen.getByRole('button', { name: 'Continue' });
      expect(continueBtn).toHaveFocus();
      expect(
        screen.queryByRole('region', { name: 'Practice prompt' }),
      ).not.toBeInTheDocument();
      await fireEvent.click(continueBtn);
      expect(
        screen.queryByRole('button', { name: 'Continue' }),
      ).not.toBeInTheDocument();
      expect(screen.getByText('Block 2/2 · Name')).toBeInTheDocument();
      const namePrompt = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      expect(namePrompt).toHaveTextContent('Name note');
      // Focus follows the prompt once the transition card goes away.
      expect(namePrompt.querySelector('.question-row')).toHaveFocus();

      for (let i = 0; i < 4; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      // Ending during the final prompt's feedback finishes the session
      // instead of discarding a passed test-out.
      await answerGuidedPrompt(true);
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      expect(
        screen.getByRole('heading', { name: 'Chapter unlocked!' }),
      ).toHaveFocus();
      expect(screen.getByText('Passed')).toBeInTheDocument();

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(stored.testedOutChapterIds).toContain('string-6-naturals');
      expect(stored.totalSessionsCompleted).toBe(1);

      // "Next" routes into the unseen High E Mirror (1st) micro-lesson.
      await fireEvent.click(
        screen.getByRole('button', { name: 'Next: High E Mirror (1st)' }),
      );
      expect(
        screen.getByRole('region', { name: 'Chapter micro-lesson' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'High E Mirror (1st)' }),
      ).toHaveFocus();

      await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(chapterStatus(2)).toBe('familiar');
      expect(chapterStatus(3)).toBe('available');
    } finally {
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('keeps chapter locked on failed interleaved Test-Out (< 80%) and counts skips against the threshold', async () => {
    vi.useFakeTimers();
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.2);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      const ch3Card = screen
        .getByRole('region', { name: 'Fretboard path' })
        .querySelectorAll('li')[2]!;
      await fireEvent.click(
        ch3Card.querySelector('.testout-btn') as HTMLButtonElement,
      );

      expect(screen.getByText(/Mixed · Find/)).toBeInTheDocument();
      // 1 wrong-then-right, 2 skipped, 7 correct -> 7/10 (70%) fails with no block transition card.
      for (let i = 0; i < 10; i += 1) {
        if (i === 5 || i === 6) {
          await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        } else {
          await answerGuidedPrompt(i >= 1);
          await vi.advanceTimersByTimeAsync(900);
        }
      }

      expect(
        screen.getByRole('heading', { name: 'Not unlocked yet' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Needs 80%')).toBeInTheDocument();
      expect(screen.getByText('7/10')).toBeInTheDocument();
      expect(screen.getByText('70%')).toBeInTheDocument();

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(stored.testedOutChapterIds ?? []).not.toContain(
        'string-6-naturals',
      );

      // Retry starts a fresh interleaved test-out of the same chapter.
      await fireEvent.click(
        screen.getByRole('button', { name: 'Retry test-out' }),
      );
      expect(
        screen.getByRole('heading', { name: 'Test out: Low E String (6th)' }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Mixed · Find/)).toBeInTheDocument();
      expect(sessionPill()).toBe('0/10');

      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );
      expect(chapterStatus(2)).toBe('locked');
    } finally {
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('guards guided session timer, auto-advance, and background audio across Settings and tab switches', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    let now = 1_000;
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const freqSpy = vi.spyOn(
      await import('$lib/audio').then((m) => m.AudioPlayer.prototype),
      'playFrequency',
    );
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Find' }),
      );
      const ch1Card = screen
        .getByRole('region', { name: 'Fretboard path' })
        .querySelectorAll('li')[0]!;
      await fireEvent.click(
        ch1Card.querySelector('.practice-btn') as HTMLButtonElement,
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );

      // Spend 8s in Settings, close, then answer in 500ms -> EWMA records 500ms.
      now += 200;
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      now += 8_000;
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      now += 500;
      await answerGuidedPrompt(true);
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('Correct!');

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      const findCards = Object.values(stored.cards ?? {}).filter(
        (c) => (c as { mode?: string }).mode === 'find-fret',
      ) as Array<{ ewmaResponseMs: number }>;
      expect(findCards.length).toBeGreaterThanOrEqual(1);
      for (const card of findCards) {
        expect(card.ewmaResponseMs).toBe(500);
      }

      // Switching away before auto-advance fires advances the solved prompt on return.
      await fireEvent.click(screen.getByRole('button', { name: 'Free Play' }));
      freqSpy.mockClear();
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      expect(freqSpy).not.toHaveBeenCalled();

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).not.toHaveTextContent('Correct!');
    } finally {
      randSpy.mockRestore();
      perfSpy.mockRestore();
      freqSpy.mockRestore();
    }
  });

  it('re-shows the micro-lesson when the user backs out without starting', async () => {
    render(App);

    await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
    await fireEvent.click(
      chapterCards()[0]!.querySelector('.practice-btn') as HTMLButtonElement,
    );
    expect(
      screen.getByRole('region', { name: 'Chapter micro-lesson' }),
    ).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(
      screen.getByRole('heading', { name: "Today's Tune-Up" }),
    ).toHaveFocus();
    const stored = JSON.parse(
      window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
    );
    expect(stored.seenLessonChapterIds ?? []).not.toContain('open-octaves');

    await fireEvent.click(
      chapterCards()[0]!.querySelector('.practice-btn') as HTMLButtonElement,
    );
    expect(
      screen.getByRole('region', { name: 'Chapter micro-lesson' }),
    ).toBeInTheDocument();
  });

  it('pauses guided auto-advance while away, then advances exactly once (Settings, tabs, Skip, End)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.05);
    const freqSpy = vi.spyOn(
      await import('$lib/audio').then((m) => m.AudioPlayer.prototype),
      'playFrequency',
    );
    render(App);

    // Name focus: an unwanted background advance would play prompt audio.
    await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
    await fireEvent.click(
      within(
        screen.getByRole('group', { name: 'Session skill focus' }),
      ).getByRole('button', { name: 'Name' }),
    );
    await fireEvent.click(
      chapterCards()[0]!.querySelector('.practice-btn') as HTMLButtonElement,
    );
    await fireEvent.click(
      screen.getByRole('button', { name: 'Start session' }),
    );
    const total = Number(/^0\/(\d+)$/.exec(sessionPill())?.[1]);
    expect(total).toBeGreaterThan(4);

    // 1) Solve, leave for Free Play before the 850ms advance fires.
    await answerGuidedPrompt(true);
    expect(
      screen.getByRole('region', { name: 'Practice prompt' }),
    ).toHaveTextContent('Correct!');
    await fireEvent.click(screen.getByRole('button', { name: 'Free Play' }));
    freqSpy.mockClear();
    await vi.advanceTimersByTimeAsync(2_000);
    await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await fireEvent.click(
      screen.getByRole('button', { name: 'Close settings' }),
    );
    expect(freqSpy).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
    expect(sessionPill()).toBe(`1/${total}`);
    expect(
      screen.getByRole('region', { name: 'Practice prompt' }),
    ).not.toHaveTextContent('Correct!');
    expect(freqSpy).toHaveBeenCalledOnce();

    // 2) Solve, open Settings while the advance timer is pending.
    await answerGuidedPrompt(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sessionPill()).toBe(`1/${total}`);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await fireEvent.click(
      screen.getByRole('button', { name: 'Close settings' }),
    );
    expect(sessionPill()).toBe(`2/${total}`);

    // 3) Skip during the feedback window advances exactly once.
    await answerGuidedPrompt(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sessionPill()).toBe(`3/${total}`);

    // 4) End mid-session: no summary, no completed-session credit, but the
    // answered cards are kept.
    await answerGuidedPrompt(true);
    await fireEvent.click(
      screen.getByRole('button', { name: 'End guided session' }),
    );
    await vi.advanceTimersByTimeAsync(2_000);
    expect(
      screen.getByRole('heading', { name: "Today's Tune-Up" }),
    ).toHaveFocus();
    expect(
      screen.queryByRole('region', { name: 'Session summary' }),
    ).not.toBeInTheDocument();
    const stored = JSON.parse(
      window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
    );
    expect(stored.totalSessionsCompleted ?? 0).toBe(0);
    const nameCards = Object.values(stored.cards ?? {}).filter(
      (c) => (c as { mode?: string }).mode === 'name-note',
    );
    expect(nameCards.length).toBeGreaterThanOrEqual(2);
  });

  it('reveals Free Play answer with honest lapse, anchor a11y, aria-describedby, and preserves reveal across Settings and tab switches', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );

      const promptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      expect(promptRegion).toHaveAttribute('data-tone', 'revealed');
      expect(promptRegion).toHaveTextContent('G · Fret 3 · near Fret 5 (A)');
      expect(promptRegion).toHaveTextContent('0/1');

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(stored.cards['find-fret:6:3']?.reps).toBe(1);
      expect(stored.cards['find-fret:6:3']?.lapses).toBe(1);
      expect(stored.cards['find-fret:6:3']?.recentOutcomes).toEqual([false]);

      // Revealed anchor marker exposes its role label and pressed=false.
      const anchorBtn = screen.getByRole('button', {
        name: 'String 6, fret 5, A, Anchor',
      });
      expect(anchorBtn).toHaveAttribute('aria-pressed', 'false');
      const targetBtn = screen.getByRole('button', {
        name: 'String 6, fret 3, G, Target',
      });
      expect(targetBtn).toHaveAttribute('aria-pressed', 'false');
      expect(targetBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'revealed',
      );

      // Next button links to feedback via aria-describedby while feedback stops live announcements.
      const nextBtn = screen.getByRole('button', { name: 'Next' });
      expect(nextBtn).toHaveFocus();
      const descId = nextBtn.getAttribute('aria-describedby');
      expect(descId).toBeTruthy();
      const feedbackEl = document.getElementById(descId!)!;
      expect(feedbackEl).toHaveAttribute('aria-live', 'off');
      expect(feedbackEl).toHaveTextContent('G · Fret 3 · near Fret 5 (A)');

      // Tapping frets after reveal does not alter score or progress.
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3, G, Target' }),
      );
      expect(promptRegion).toHaveTextContent('0/1');

      // Opening/closing Settings or switching tabs preserves the revealed prompt.
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      expect(promptRegion).toHaveAttribute('data-tone', 'revealed');
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Free Play' }));
      const restoredPromptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      expect(restoredPromptRegion).toHaveAttribute('data-tone', 'revealed');

      await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(restoredPromptRegion).not.toHaveAttribute('data-tone', 'revealed');
      expect(restoredPromptRegion.querySelector('.question-row')).toHaveFocus();
      expect(
        screen.getByRole('button', { name: 'Reveal answer' }),
      ).toBeInTheDocument();
    } finally {
      randSpy.mockRestore();
    }
  });

  it('handles Free Play wrong-then-reveal without double-lapse, suppresses colliding anchor, and reveals Name mode', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      const promptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 5' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );
      const afterWrongReveal = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(afterWrongReveal.cards['find-fret:6:3']?.lapses).toBe(1);
      expect(afterWrongReveal.cards['find-fret:6:3']?.reps).toBe(1);
      expect(promptRegion).toHaveTextContent('0/1');
      expect(
        screen.queryByRole('button', { name: 'String 6, fret 5, A, Anchor' }),
      ).not.toBeInTheDocument();
      const wrongBtn = screen.getByRole('button', {
        name: 'String 6, fret 5, A, Wrong',
      });
      expect(wrongBtn).toHaveAttribute('aria-pressed', 'false');
      expect(wrongBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'wrong',
      );
      expect(
        wrongBtn.querySelector('.marker svg.marker-cross'),
      ).toBeInTheDocument();
      const revealedBtn = screen.getByRole('button', {
        name: 'String 6, fret 3, G, Target',
      });
      expect(revealedBtn).toHaveAttribute('aria-pressed', 'false');
      expect(revealedBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'revealed',
      );

      // Name mode reveal highlights the target pitch class in NotePicker.
      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );
      expect(promptRegion).toHaveAttribute('data-tone', 'revealed');
      const revealedKeys = screen
        .getByRole('group', { name: 'Choose note name' })
        .querySelectorAll('button[data-state="revealed"]');
      expect(revealedKeys).toHaveLength(1);
      expect(revealedKeys[0]).toBeDisabled();
      expect(
        JSON.parse(window.localStorage.getItem('fretdot:progress:v1') ?? '{}')
          .cards['name-note:6:3']?.lapses,
      ).toBe(1);
    } finally {
      randSpy.mockRestore();
    }
  });

  it('reveals Guided Session answer, handles wrong-then-reveal without double-lapse, and finishes Test-Out on final reveal + End', async () => {
    vi.useFakeTimers();
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        chapterCards()[0]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );
      const total = Number(/^0\/(\d+)$/.exec(sessionPill())?.[1]);

      // Wrong tap -> Reveal logs exactly 1 lapse (mirrored 6:0 & 6:12) and single 0/1 score.
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 1' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );

      const promptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      expect(promptRegion).toHaveAttribute('data-tone', 'revealed');
      expect(promptRegion).toHaveTextContent(
        'E · Open · octave of 6th string · Fret 12',
      );
      expect(promptRegion).toHaveTextContent('0/1');

      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(stored.cards['find-fret:6:0']?.lapses).toBe(1);
      expect(stored.cards['find-fret:6:12']?.lapses).toBe(1);
      expect(stored.cards['find-fret:6:0']?.reps).toBe(1);

      // Opening/closing Settings preserves the revealed guided prompt.
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      expect(promptRegion).toHaveAttribute('data-tone', 'revealed');
      expect(sessionPill()).toBe(`0/${total}`);

      const nextBtn = screen.getByRole('button', { name: 'Next' });
      await fireEvent.click(nextBtn);
      expect(sessionPill()).toBe(`1/${total}`);
      expect(promptRegion).not.toHaveAttribute('data-tone', 'revealed');
      expect(promptRegion.querySelector('.question-row')).toHaveFocus();

      // Test-Out (interleaved): 9 correct + reveal on prompt 10 + End finishes and passes (9/10 = 90%).
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );
      await fireEvent.click(
        chapterCards()[2]!.querySelector('.testout-btn') as HTMLButtonElement,
      );
      for (let i = 0; i < 9; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      expect(
        screen.getByRole('heading', { name: 'Chapter unlocked!' }),
      ).toBeInTheDocument();
      expect(screen.getByText('9/10')).toBeInTheDocument();
      const afterTestOut = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(afterTestOut.testedOutChapterIds).toContain('string-6-naturals');
      expect(afterTestOut.unlockedChapterIds).toContain('string-1-mirror');
    } finally {
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('backfills sticky unlocks and migrates legacy chapter IDs on boot without writing on empty boot', async () => {
    const emptyRender = render(App);
    expect(window.localStorage.getItem('fretdot:progress:v1')).toBeNull();
    emptyRender.unmount();

    const { getChapterById } = await import('$lib/progress');
    const ch1 = getChapterById('open-octaves')!;
    const legacyCards: Record<string, unknown> = {};
    for (const pos of ch1.positions) {
      const key = `find-fret:${pos.stringNumber}:${pos.fret}`;
      legacyCards[key] = {
        key,
        mode: 'find-fret',
        position: pos,
        stabilityDays: 5,
        difficulty: 5,
        lastReviewMs: Date.now(),
        reps: 2,
        lapses: 0,
        ewmaResponseMs: 3_500,
        recentOutcomes: [true, true],
      };
    }
    window.localStorage.setItem(
      'fretdot:progress:v1',
      JSON.stringify({
        version: 1,
        cards: legacyCards,
        testedOutChapterIds: ['strings-2-1-naturals'],
        seenLessonChapterIds: ['open-landmarks'],
        totalSessionsCompleted: 0,
        updatedAtMs: Date.now(),
      }),
    );

    render(App);
    const backfilled = JSON.parse(
      window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
    );
    expect(backfilled.unlockedChapterIds).toContain('fret-landmarks');
    expect(backfilled.testedOutChapterIds).toEqual([
      'string-1-mirror',
      'string-2-naturals',
    ]);
    expect(backfilled.seenLessonChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
    ]);
  });

  it('scopes Free Play accidentalExposure to All filter and flips spelling when balanced', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      for (const s of ['5', '4', '3', '2', '1']) {
        await fireEvent.click(
          screen.getByRole('button', { name: `String ${s}` }),
        );
      }
      await fireEvent.change(screen.getByLabelText('From fret'), {
        target: { value: '4' },
      });
      await fireEvent.change(screen.getByLabelText('To fret'), {
        target: { value: '4' },
      });
      await fireEvent.click(screen.getByRole('button', { name: 'Sharp #' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );
      const sharpOnlyStored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(
        sharpOnlyStored.cards['find-fret:6:4']?.accidentalExposure,
      ).toBeUndefined();

      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Accidentals filter' }),
        ).getByRole('button', { name: 'All' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('G#');
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );
      const afterRevealStored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(
        afterRevealStored.cards['find-fret:6:4']?.accidentalExposure,
      ).toBeUndefined();

      await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('G#');
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 4' }),
      );
      const allStored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(allStored.cards['find-fret:6:4']?.accidentalExposure).toEqual({
        sharp: 1,
        flat: 0,
      });

      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      expect(
        screen.getByRole('region', { name: 'Practice prompt' }),
      ).toHaveTextContent('A♭');
    } finally {
      randSpy.mockRestore();
    }
  });

  it('shows Needs Name / Needs Find pills at exact Familiar boundary only in Combined filter', async () => {
    window.localStorage.setItem(
      'fretdot:progress:v1',
      JSON.stringify({
        version: 1,
        cards: {
          'find-fret:6:3': {
            key: 'find-fret:6:3',
            mode: 'find-fret',
            position: { stringNumber: 6, fret: 3 },
            stabilityDays: 1,
            difficulty: 5,
            lastReviewMs: Date.now(),
            reps: 2,
            lapses: 0,
            ewmaResponseMs: 4_000,
            recentOutcomes: [true, true],
          },
          'name-note:6:5': {
            key: 'name-note:6:5',
            mode: 'name-note',
            position: { stringNumber: 6, fret: 5 },
            stabilityDays: 1,
            difficulty: 5,
            lastReviewMs: Date.now(),
            reps: 2,
            lapses: 0,
            ewmaResponseMs: 4_000,
            recentOutcomes: [true, true],
          },
          'find-fret:6:1': {
            key: 'find-fret:6:1',
            mode: 'find-fret',
            position: { stringNumber: 6, fret: 1 },
            stabilityDays: 1,
            difficulty: 5,
            lastReviewMs: Date.now(),
            reps: 1,
            lapses: 0,
            ewmaResponseMs: 2_000,
            recentOutcomes: [true],
          },
        },
        testedOutChapterIds: [],
        unlockedChapterIds: [],
        seenLessonChapterIds: [],
        totalSessionsCompleted: 0,
        updatedAtMs: Date.now(),
      }),
    );

    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));

    await fireEvent.click(
      screen.getByRole('button', { name: /String 6, fret 3,/ }),
    );
    expect(screen.getByText('Needs Name')).toBeInTheDocument();
    const inspector = screen.getByRole('region', {
      name: 'Fret mastery details',
    });
    expect(inspector.querySelectorAll('.metric')[0]).toHaveAttribute(
      'data-lagging',
      'false',
    );
    expect(inspector.querySelectorAll('.metric')[1]).toHaveAttribute(
      'data-lagging',
      'true',
    );

    // Hidden when switching to single-mode Name filter.
    await fireEvent.click(
      within(
        screen.getByRole('group', { name: 'Heatmap skill filter' }),
      ).getByRole('button', { name: 'Name' }),
    );
    expect(screen.queryByText('Needs Name')).not.toBeInTheDocument();

    await fireEvent.click(
      within(
        screen.getByRole('group', { name: 'Heatmap skill filter' }),
      ).getByRole('button', { name: 'Combined' }),
    );
    await fireEvent.click(
      screen.getByRole('button', { name: /String 6, fret 5,/ }),
    );
    expect(screen.getByText('Needs Find')).toBeInTheDocument();
    expect(inspector.querySelectorAll('.metric')[0]).toHaveAttribute(
      'data-lagging',
      'true',
    );

    // 1-tier gap (learning vs unseen) shows no imbalance pill.
    await fireEvent.click(
      screen.getByRole('button', { name: /String 6, fret 1,/ }),
    );
    expect(inspector.querySelector('.imbalance-pill')).not.toBeInTheDocument();
  });

  it('shows calm post-answer speed cues calibrated by mode and omits them on distracted or retry answers', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    let nowMs = 1_000;
    const perfSpy = vi
      .spyOn(performance, 'now')
      .mockImplementation(() => nowMs);
    try {
      render(App);

      // Find mode: 1.1s first try -> shows full formatted latency + Instant.
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      nowMs = 2_100;
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );
      const promptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      const feedbackEl = promptRegion.querySelector('.feedback')!;
      expect(feedbackEl).toHaveAttribute('aria-atomic', 'true');
      expect(feedbackEl.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Correct! G · Fret 3 · 1.1 s Instant',
      );
      expect(promptRegion.querySelector('.latency-cue')).toHaveAttribute(
        'data-pace',
        'instant',
      );

      // Find mode: 2.0s first try -> steady (NO Instant).
      randSpy.mockReturnValue(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      nowMs += 2_000;
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, open' }),
      );
      expect(promptRegion).toHaveTextContent('2.0 s');
      expect(promptRegion.querySelector('.latency-cue')).toHaveAttribute(
        'data-pace',
        'steady',
      );
      expect(promptRegion).not.toHaveTextContent('Instant');

      // Find mode: 4.0s first try -> slow pace.
      randSpy.mockReturnValue(2.5 / 71);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      nowMs += 4_000;
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );
      expect(promptRegion.querySelector('.latency-cue')).toHaveAttribute(
        'data-pace',
        'slow',
      );

      // Find mode retry after miss: omits latency cue.
      randSpy.mockReturnValue(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      nowMs += 500;
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 1' }),
      );
      nowMs += 300;
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, open' }),
      );
      expect(promptRegion).toHaveTextContent('Correct! E');
      expect(
        promptRegion.querySelector('.latency-cue'),
      ).not.toBeInTheDocument();

      // Name mode: 2.0s first try -> Instant (because +400ms mode budget).
      randSpy.mockReturnValue(0.05);
      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      nowMs += 2_000;
      await fireEvent.click(screen.getByRole('button', { name: 'G' }));
      expect(promptRegion).toHaveTextContent('2.0 s');
      expect(promptRegion).toHaveTextContent('Instant');

      // Distracted (>15s): omits latency cue.
      randSpy.mockReturnValue(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      nowMs += 16_000;
      await fireEvent.click(screen.getByRole('button', { name: 'E' }));
      expect(promptRegion).toHaveTextContent('Correct! E');
      expect(
        promptRegion.querySelector('.latency-cue'),
      ).not.toBeInTheDocument();
      expect(promptRegion).not.toHaveTextContent(/\d\.\d s/);
      expect(promptRegion).not.toHaveTextContent('Instant');

      // Retry after miss: omits latency cue (6:0 excluded -> 6:3 is index 2 of 77).
      randSpy.mockReturnValue(2.5 / 77);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      nowMs += 500;
      await fireEvent.click(screen.getByRole('button', { name: 'C' }));
      nowMs += 400;
      await fireEvent.click(screen.getByRole('button', { name: 'G' }));
      expect(promptRegion).toHaveTextContent('Correct! G');
      expect(
        promptRegion.querySelector('.latency-cue'),
      ).not.toBeInTheDocument();
      expect(promptRegion).not.toHaveTextContent(/\d\.\d s/);
      expect(promptRegion).not.toHaveTextContent('Instant');
    } finally {
      randSpy.mockRestore();
      perfSpy.mockRestore();
    }
  });

  it('surfaces half-step (E–F, B–C), octave bridge, and G–B shift hints in EN and Solfège without spoiling Name mode', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      render(App);

      // 1) Half-step E–F hint on 6:0 (tapping 6:1 = F) in EN and Solfège.
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 1' }),
      );
      const promptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      expect(promptRegion).toHaveTextContent(
        "That's F · E–F is a half step (1 fret)",
      );

      await fireEvent.click(screen.getByRole('button', { name: 'Solfège' }));
      expect(promptRegion).toHaveTextContent('Mi–Fa is a half step (1 fret)');
      await fireEvent.click(screen.getByRole('button', { name: 'EN' }));

      // 2) Half-step B–C / Si–Do hint on 5:2 (B, index 12+2 = 14 -> 13 of 71 after 6:0 removed).
      randSpy.mockReturnValue(13.5 / 71);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      expect(promptRegion).toHaveTextContent('Find B on the 5th string');
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 5, fret 3' }),
      );
      expect(promptRegion).toHaveTextContent('B–C is a half step (1 fret)');
      await fireEvent.click(screen.getByRole('button', { name: 'Solfège' }));
      expect(promptRegion).toHaveTextContent('Si–Do is a half step (1 fret)');
      await fireEvent.click(screen.getByRole('button', { name: 'EN' }));

      // 3) Octave bridge on 4:7 (A, index 24+7 = 31 of 71 since 5:2=14 < 31 -> 30 of 71).
      randSpy.mockReturnValue(30.5 / 71);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      expect(promptRegion).toHaveTextContent('Find A on the 4th string');
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 4, fret 5' }),
      );
      expect(promptRegion).toHaveTextContent(
        'octave (+2 frets) from 6th string · Fret 5',
      );
      const findBridgeBtn = screen.getByRole('button', {
        name: 'String 6, fret 5, A, Octave',
      });
      expect(findBridgeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(findBridgeBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'octave',
      );
      expect(findBridgeBtn.querySelector('.marker')).toHaveAttribute(
        'data-pulse',
        'true',
      );

      // Name mode on 4:7 (A, 78 candidates -> index 26 + 7 = 33): bridge marker MUST be unlabeled.
      randSpy.mockReturnValue(33.5 / 78);
      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      expect(promptRegion).toHaveTextContent('Name note: 4th string · Fret 7');
      // Switching mode clears stale error bridge from previous prompt.
      expect(
        screen.queryByRole('button', { name: 'String 6, fret 5, A, Octave' }),
      ).not.toBeInTheDocument();

      await fireEvent.click(screen.getByRole('button', { name: 'C' }));
      expect(promptRegion).toHaveTextContent(
        'octave (+2 frets) from 6th string · Fret 5',
      );
      const nameBridgeBtn = screen.getByRole('button', {
        name: 'String 6, fret 5, Octave',
      });
      expect(nameBridgeBtn).toHaveTextContent('');
      expect(nameBridgeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(nameBridgeBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'octave',
      );
      expect(nameBridgeBtn.querySelector('.marker')).toHaveAttribute(
        'data-pulse',
        'true',
      );

      // 4) G–B shift bridge on 2:8 (G): Skip removes 4:7 (index 33) from 78 -> index 59 of 77.
      randSpy.mockReturnValue(59.5 / 77);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      // Stale 6:5 bridge clears on Skip.
      expect(
        screen.queryByRole('button', { name: 'String 6, fret 5, Octave' }),
      ).not.toBeInTheDocument();
      expect(promptRegion).toHaveTextContent('Name note: 2nd string · Fret 8');
      await fireEvent.click(screen.getByRole('button', { name: 'C' }));
      expect(promptRegion).toHaveTextContent(
        'G–B shift (+3 frets) from 4th string · Fret 5',
      );
      const gbBridgeBtn = screen.getByRole('button', {
        name: 'String 4, fret 5, Octave',
      });
      expect(gbBridgeBtn).toHaveTextContent('');
      expect(gbBridgeBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'octave',
      );
      expect(gbBridgeBtn.querySelector('.marker')).toHaveAttribute(
        'data-pulse',
        'true',
      );
      await fireEvent.click(screen.getByRole('button', { name: 'Solfège' }));
      expect(promptRegion).toHaveTextContent(
        'Sol–Si shift (+3 frets) from 4th string · Fret 5',
      );
    } finally {
      randSpy.mockRestore();
    }
  });

  it('handles Show anchor collision, post-anchor wrong tap, !solved/!revealed guards, Name landmark non-spoiler, and Skip reset', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      const promptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      expect(
        screen.queryByRole('button', { name: 'Show anchor' }),
      ).not.toBeInTheDocument();

      // Miss #1 on 6:4, Miss #2 on 6:5 (actively collides with nearest anchor 6:5).
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 4' }),
      );
      expect(
        screen.queryByRole('button', { name: 'Show anchor' }),
      ).not.toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 5' }),
      );
      const wrongFret5 = screen.getByRole('button', {
        name: 'String 6, fret 5, A, Wrong',
      });
      expect(wrongFret5.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'wrong',
      );
      expect(
        wrongFret5.querySelector('.marker svg.marker-cross'),
      ).toBeInTheDocument();

      const showAnchorBtn = screen.getByRole('button', { name: 'Show anchor' });
      await fireEvent.click(showAnchorBtn);

      expect(promptRegion).toHaveAttribute('data-tone', 'hint');
      expect(promptRegion).toHaveTextContent('Anchor: Fret 5 (A)');
      expect(
        screen.queryByRole('button', { name: 'Show anchor' }),
      ).not.toBeInTheDocument();

      const questionRow = promptRegion.querySelector('.question-row')!;
      expect(questionRow).toHaveFocus();
      const descId = questionRow.getAttribute('aria-describedby');
      expect(descId).toBeTruthy();
      const feedbackEl = document.getElementById(descId!)!;
      expect(feedbackEl).toHaveAttribute('aria-live', 'off');
      expect(feedbackEl).toHaveAttribute('aria-atomic', 'true');

      // Anchor marker replaced the colliding wrong marker at 6:5.
      const anchorBtn = screen.getByRole('button', {
        name: 'String 6, fret 5, A, Anchor',
      });
      expect(anchorBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'preview',
      );
      expect(anchorBtn.querySelector('.marker')).toHaveAttribute(
        'data-pulse',
        'true',
      );

      // Tapping the anchor fret AFTER Show anchor keeps the wrong cross marker visible.
      await fireEvent.click(anchorBtn);
      const wrongFret5After = screen.getByRole('button', {
        name: 'String 6, fret 5, A, Wrong',
      });
      expect(wrongFret5After.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'wrong',
      );
      expect(
        wrongFret5After.querySelector('.marker svg.marker-cross'),
      ).toBeInTheDocument();

      // Showing anchor does not log an extra lapse or rep.
      const stored = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(stored.cards['find-fret:6:3']?.lapses).toBe(1);
      expect(stored.cards['find-fret:6:3']?.reps).toBe(1);

      // Solving clears drillHintAnchor while wrongAttemptCount >= 2; !solved hides Show anchor.
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );
      expect(
        screen.queryByRole('button', { name: 'Show anchor' }),
      ).not.toBeInTheDocument();

      // Skip clears state cleanly and 2 misses on the next prompt re-enables Show anchor;
      // Reveal hides Show anchor (!revealed guard).
      randSpy.mockReturnValue(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      expect(
        screen.queryByRole('button', { name: 'String 6, fret 5, A, Anchor' }),
      ).not.toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 1' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 2' }),
      );
      expect(
        screen.getByRole('button', { name: 'Show anchor' }),
      ).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );
      expect(
        screen.queryByRole('button', { name: 'Show anchor' }),
      ).not.toBeInTheDocument();

      // Free Play Name mode on landmark 6:5 (A, index 5 of 78): Show anchor octave MUST be unlabeled.
      randSpy.mockReturnValue(5.5 / 78);
      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      expect(promptRegion).toHaveTextContent('Name note: 6th string · Fret 5');
      await fireEvent.click(screen.getByRole('button', { name: 'C' }));
      await fireEvent.click(screen.getByRole('button', { name: 'D' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Show anchor' }),
      );
      expect(promptRegion).toHaveTextContent(
        'Anchor: Octave of 4th string · Fret 7',
      );
      const octaveAnchorBtn = screen.getByRole('button', {
        name: 'String 4, fret 7, Octave',
      });
      expect(octaveAnchorBtn).toHaveTextContent('');
      expect(octaveAnchorBtn).toHaveAttribute('aria-pressed', 'false');
      expect(octaveAnchorBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'octave',
      );
    } finally {
      randSpy.mockRestore();
    }
  });

  it('covers Guided Session Find and Name speed cues, distracted omission, unlabeled bridges, and Show anchor cleanup', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    let nowMs = 1_000;
    const perfSpy = vi
      .spyOn(performance, 'now')
      .mockImplementation(() => nowMs);
    try {
      // Unlock Chapter 6 (string-4-octaves) directly so Guided Name hits an octave bridge.
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {},
          testedOutChapterIds: [],
          unlockedChapterIds: [
            'fret-landmarks',
            'string-6-naturals',
            'string-1-mirror',
            'string-5-naturals',
            'string-4-octaves',
          ],
          seenLessonChapterIds: ['string-4-octaves'],
          totalSessionsCompleted: 0,
          updatedAtMs: Date.now(),
        }),
      );
      render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        chapterCards()[0]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );

      const promptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      // Guided Find: fast first try shows speed cue + Instant.
      nowMs += 900;
      await answerGuidedPrompt(true);
      expect(promptRegion).toHaveTextContent('0.9 s');
      expect(promptRegion).toHaveTextContent('Instant');

      await vi.advanceTimersByTimeAsync(900);
      expect(
        promptRegion.querySelector('.latency-cue'),
      ).not.toBeInTheDocument();

      // Guided Find: 2 misses -> Show anchor -> no extra lapse -> answer omits speed cue.
      const text = promptRegion.textContent ?? '';
      const match = /Find ([A-G]) on the (\d)(?:st|nd|rd|th) string/.exec(text);
      expect(match).not.toBeNull();
      const s = Number(match![2]) as GuitarStringNumber;
      const targetName = findFretButtonName(match![1]!, s);
      const wrongFrets: string[] = [];
      for (let f = 1; f <= 12 && wrongFrets.length < 2; f += 1) {
        if (NATURAL_LABELS[getNoteAt(s, f).pitchClass] !== match![1]) {
          wrongFrets.push(`String ${s}, fret ${f}`);
        }
      }
      await fireEvent.click(
        screen.getByRole('button', { name: wrongFrets[0]! }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: wrongFrets[1]! }),
      );

      const totalLapses = () =>
        Object.values(
          (
            JSON.parse(
              window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
            ) as { cards?: Record<string, { lapses?: number }> }
          ).cards ?? {},
        ).reduce((sum, card) => sum + (card.lapses ?? 0), 0);

      const lapsesBefore = totalLapses();
      await fireEvent.click(
        screen.getByRole('button', { name: 'Show anchor' }),
      );
      expect(promptRegion).toHaveAttribute('data-tone', 'hint');
      expect(
        screen.queryByRole('button', { name: 'Show anchor' }),
      ).not.toBeInTheDocument();
      const guidedQuestionRow = promptRegion.querySelector('.question-row')!;
      expect(guidedQuestionRow).toHaveFocus();
      const guidedDescId = guidedQuestionRow.getAttribute('aria-describedby');
      expect(guidedDescId).toBeTruthy();
      expect(document.getElementById(guidedDescId!)).toBe(
        promptRegion.querySelector('.feedback'),
      );
      expect(totalLapses()).toBe(lapsesBefore);

      await fireEvent.click(screen.getByRole('button', { name: targetName }));
      expect(
        promptRegion.querySelector('.latency-cue'),
      ).not.toBeInTheDocument();

      // Switch to Chapter 6 (string-4-octaves) in Name focus for Guided name-note tests.
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Name' }),
      );
      await fireEvent.click(
        chapterCards()[5]!.querySelector('.practice-btn') as HTMLButtonElement,
      );

      const namePromptRegion = screen.getByRole('region', {
        name: 'Practice prompt',
      });
      // Name prompt #1: pick 4:7 (A, index 4 of 8 string-4 naturals).
      randSpy.mockReturnValue(4.5 / 8);
      // Prompt 1 is already generated on start; inspect its note and test 2.0s Instant.
      nowMs += 2_000;
      await answerGuidedPrompt(true);
      expect(namePromptRegion).toHaveTextContent('2.0 s');
      expect(namePromptRegion).toHaveTextContent('Instant');

      // Advance to prompt #2: distracted (>15s) omits speed cue.
      await vi.advanceTimersByTimeAsync(900);
      nowMs += 16_000;
      await answerGuidedPrompt(true);
      expect(
        namePromptRegion.querySelector('.latency-cue'),
      ).not.toBeInTheDocument();

      // Advance to prompt #3: force string 4 fret 7 (A) for unlabeled octave bridge + 2-miss Show anchor.
      await vi.advanceTimersByTimeAsync(900);
      const nameText = namePromptRegion.textContent ?? '';
      const nameMatch = /Name note: 4th string · (Open|Fret (\d+))/.exec(
        nameText,
      );
      expect(nameMatch).not.toBeNull();
      const currentFret = nameMatch![2] ? Number(nameMatch![2]) : 0;
      const currentPc = getNoteAt(4, currentFret).pitchClass;
      const wrongNotes = [0, 2, 4, 5, 7, 9, 11]
        .filter((pc) => pc !== currentPc && Math.abs(pc - currentPc) !== 1)
        .map((pc) => NATURAL_LABELS[pc]!);

      // Pick a non-half-step wrong note to trigger octave-bridge on fret >= 2.
      await fireEvent.click(
        screen.getByRole('button', { name: wrongNotes[0]! }),
      );
      if (currentFret >= 2) {
        expect(namePromptRegion).toHaveTextContent('octave (+2 frets)');
        const guidedBridge = screen.getByRole('button', {
          name: `String 6, fret ${currentFret - 2}, Octave`,
        });
        expect(guidedBridge).toHaveTextContent('');
        expect(guidedBridge.querySelector('.marker')).toHaveAttribute(
          'data-pulse',
          'true',
        );
      }

      // Second miss unlocks Show anchor in Guided Name mode; click clears button & adds no lapse.
      await fireEvent.click(
        screen.getByRole('button', { name: wrongNotes[1]! }),
      );
      const lapsesNameBefore = totalLapses();
      await fireEvent.click(
        screen.getByRole('button', { name: 'Show anchor' }),
      );
      expect(namePromptRegion).toHaveAttribute('data-tone', 'hint');
      expect(
        screen.queryByRole('button', { name: 'Show anchor' }),
      ).not.toBeInTheDocument();
      expect(namePromptRegion.querySelector('.question-row')).toHaveFocus();
      expect(totalLapses()).toBe(lapsesNameBefore);

      // Skip clears stale bridge/anchor markers.
      await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      expect(
        screen.queryByRole('button', { name: /Octave$/ }),
      ).not.toBeInTheDocument();
    } finally {
      randSpy.mockRestore();
      perfSpy.mockRestore();
    }
  });

  it('keeps focus on question-row and plays prompt audio only on name-note across interleaved mode switches', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const audioMod = await import('$lib/audio');
    const freqSpy = vi.spyOn(audioMod.AudioPlayer.prototype, 'playFrequency');
    try {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        chapterCards()[2]!.querySelector('.testout-btn') as HTMLButtonElement,
      );

      expect(screen.getByText(/Mixed · Find/)).toBeInTheDocument();
      expect(
        screen.queryByRole('group', { name: 'Choose note name' }),
      ).not.toBeInTheDocument();

      let sawModeSwitchToName = false;
      let sawModeSwitchToFind = false;
      let lastMode: 'find-fret' | 'name-note' = 'find-fret';
      const settingsBtn = screen.getByRole('button', { name: 'Settings' });

      for (let i = 0; i < 6; i += 1) {
        await answerGuidedPrompt(true);
        // Clear answer-confirmation audio and move focus off .question-row BEFORE advancing.
        freqSpy.mockClear();
        settingsBtn.focus();
        expect(
          screen
            .getByRole('region', { name: 'Practice prompt' })
            .querySelector('.question-row'),
        ).not.toHaveFocus();

        await vi.advanceTimersByTimeAsync(900);
        const promptRegion = screen.getByRole('region', {
          name: 'Practice prompt',
        });
        const isName = (promptRegion.textContent ?? '').includes('Name note');
        const nextMode: 'find-fret' | 'name-note' = isName
          ? 'name-note'
          : 'find-fret';
        if (nextMode !== lastMode) {
          expect(promptRegion.querySelector('.question-row')).toHaveFocus();
          if (nextMode === 'name-note') {
            sawModeSwitchToName = true;
            expect(screen.getByText(/Mixed · Name/)).toBeInTheDocument();
            expect(
              screen.getByRole('group', { name: 'Choose note name' }),
            ).toBeInTheDocument();
            expect(freqSpy).toHaveBeenCalledOnce();
          } else {
            sawModeSwitchToFind = true;
            expect(screen.getByText(/Mixed · Find/)).toBeInTheDocument();
            expect(
              screen.queryByRole('group', { name: 'Choose note name' }),
            ).not.toBeInTheDocument();
            expect(freqSpy).not.toHaveBeenCalled();
          }
        }
        lastMode = nextMode;
      }

      expect(sawModeSwitchToName).toBe(true);
      expect(sawModeSwitchToFind).toBe(true);
    } finally {
      freqSpy.mockRestore();
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('launches a Chapter 9 multi-note sweep session using MicroLessonCard controls and preserves focus across string changes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {},
          testedOutChapterIds: [],
          unlockedChapterIds: [
            'fret-landmarks',
            'string-6-naturals',
            'string-1-mirror',
            'string-5-naturals',
            'string-4-octaves',
            'string-3-octaves',
            'string-2-naturals',
            'full-neck-naturals',
          ],
          seenLessonChapterIds: [],
          totalSessionsCompleted: 0,
          updatedAtMs: Date.now(),
        }),
      );
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.practice-btn') as HTMLButtonElement,
      );

      await fireEvent.click(
        within(screen.getByRole('group', { name: 'Sweep pattern' })).getByRole(
          'button',
          { name: '4ths' },
        ),
      );
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'String direction' }),
        ).getByRole('button', { name: '1→6' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );

      expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
      expect(screen.getByText(/4ths · Find .+ \(1→6\)/)).toBeInTheDocument();
      expect(sessionPill()).toBe('0/18');
      const dots = Array.from(document.querySelectorAll('.sweep-dot')).map(
        (el) => el.textContent?.trim(),
      );
      expect(dots).toEqual(['1', '2', '3', '4', '5', '6']);

      // Simulate focus staying on the answered fretboard button across a cross-string step.
      const settingsBtn = screen.getByRole('button', { name: 'Settings' });
      await answerGuidedPrompt(true);
      settingsBtn.focus();
      await vi.advanceTimersByTimeAsync(900);
      expect(
        screen
          .getByRole('region', { name: 'Practice prompt' })
          .querySelector('.question-row'),
      ).toHaveFocus();
    } finally {
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('graduates Auto from blocked to Mixed, honors Lesson Mixed override, keeps Ch 9 blocked, and guards hidden Blocked on Test-Out', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {
            'find-fret:6:5': {
              mode: 'find-fret',
              position: { stringNumber: 6, fret: 5 },
              stabilityDays: 0.4,
              difficulty: 7,
              lastReviewMs: 0,
              reps: 1,
              lapses: 1,
              ewmaResponseMs: 3_500,
              recentOutcomes: [false],
            },
          },
          testedOutChapterIds: ['open-octaves'],
          unlockedChapterIds: [
            'fret-landmarks',
            'string-6-naturals',
            'string-1-mirror',
            'string-5-naturals',
            'string-4-octaves',
            'string-3-octaves',
            'string-2-naturals',
            'full-neck-naturals',
          ],
          seenLessonChapterIds: ['open-octaves', 'fret-landmarks'],
          totalSessionsCompleted: 1,
          updatedAtMs: Date.now(),
        }),
      );
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));

      // Available chapter under Auto starts blocked.
      await fireEvent.click(
        chapterCards()[1]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      // Familiar chapter under Auto graduates to interleaved Mixed.
      await fireEvent.click(
        chapterCards()[0]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      expect(screen.getByText(/Mixed · Find/)).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      // Weak spots defaults to Mixed.
      await fireEvent.click(
        screen.getByRole('button', { name: /Drill weak spots/ }),
      );
      expect(screen.getByText(/Mixed ·/)).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      // Selecting Mixed overrides an available chapter via MicroLessonCard, while Ch 9 stays blocked.
      await fireEvent.click(
        chapterCards()[1]!.querySelector('.lesson-btn') as HTMLButtonElement,
      );
      await fireEvent.click(
        within(screen.getByRole('group', { name: 'Session order' })).getByRole(
          'button',
          { name: 'Mixed' },
        ),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );
      expect(screen.getByText(/Mixed · Find/)).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      // Ch 9 ignores Mixed override and stays blocked.
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );
      expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      // Hidden Blocked does NOT override Test-Out when sessionFocus !== 'both'.
      await fireEvent.click(
        within(screen.getByRole('group', { name: 'Session order' })).getByRole(
          'button',
          { name: 'Blocked' },
        ),
      );
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Find' }),
      );
      expect(
        screen.queryByRole('group', { name: 'Session order' }),
      ).not.toBeInTheDocument();
      await fireEvent.click(
        chapterCards()[9]!.querySelector('.testout-btn') as HTMLButtonElement,
      );
      expect(screen.getByText(/Mixed · Find/)).toBeInTheDocument();
    } finally {
      randSpy.mockRestore();
    }
  });

  it('preserves Blocked across Retry and Next chapter, and persists boot-only legacy migration in one write', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.2);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    try {
      // Seed a legacy save where syncStickyUnlocks is a no-op (only seenLessonChapterIds is legacy).
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {},
          unlockedChapterIds: [],
          testedOutChapterIds: [],
          seenLessonChapterIds: ['open-landmarks'],
          totalSessionsCompleted: 0,
          updatedAtMs: 1_000,
        }),
      );
      setItemSpy.mockClear();

      render(App);
      const progressWrites = setItemSpy.mock.calls.filter(
        ([key]) => key === 'fretdot:progress:v1',
      );
      expect(progressWrites).toHaveLength(1);
      expect(JSON.parse(progressWrites[0]![1]).seenLessonChapterIds).toEqual([
        'open-octaves',
        'fret-landmarks',
      ]);

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(screen.getByRole('group', { name: 'Session order' })).getByRole(
          'button',
          { name: 'Blocked' },
        ),
      );
      await fireEvent.click(
        chapterCards()[2]!.querySelector('.testout-btn') as HTMLButtonElement,
      );
      expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
      for (let i = 0; i < 10; i += 1) {
        await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        if (screen.queryByRole('button', { name: 'Continue' })) {
          await fireEvent.click(
            screen.getByRole('button', { name: 'Continue' }),
          );
        }
      }
      await fireEvent.click(
        screen.getByRole('button', { name: 'Retry test-out' }),
      );
      expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
      // Now pass all 10 prompts and verify Next chapter preserves Blocked.
      for (let i = 0; i < 10; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
        if (screen.queryByRole('button', { name: 'Continue' })) {
          await fireEvent.click(
            screen.getByRole('button', { name: 'Continue' }),
          );
        }
      }
      await fireEvent.click(
        screen.getByRole('button', { name: 'Next: High E Mirror (1st)' }),
      );
      expect(
        within(screen.getByRole('group', { name: 'Session order' })).getByRole(
          'button',
          { name: 'Blocked' },
        ),
      ).toHaveAttribute('aria-pressed', 'true');
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );
      expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
    } finally {
      setItemSpy.mockRestore();
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('defaults familiar Ch 9 to 4ths/1→6, preserves Lesson overrides on Practice again, and resets overrides on Back/Exit', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {},
          testedOutChapterIds: ['full-neck-naturals'],
          unlockedChapterIds: [
            'fret-landmarks',
            'string-6-naturals',
            'string-1-mirror',
            'string-5-naturals',
            'string-4-octaves',
            'string-3-octaves',
            'string-2-naturals',
            'full-neck-naturals',
            'bass-accidentals',
          ],
          seenLessonChapterIds: ['full-neck-naturals'],
          totalSessionsCompleted: 2,
          updatedAtMs: Date.now(),
        }),
      );
      const firstRender = render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));

      // Direct Practice on familiar Ch 9 uses 4ths + 1→6 default.
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      expect(screen.getByText(/4ths · Find .+ \(1→6\)/)).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      // Opening Lesson shows 4ths + 1→6 pressed; picking Anti-pattern + Shuffle overrides for session + Practice again.
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.lesson-btn') as HTMLButtonElement,
      );
      expect(
        within(screen.getByRole('group', { name: 'Sweep pattern' })).getByRole(
          'button',
          { name: '4ths' },
        ),
      ).toHaveAttribute('aria-pressed', 'true');
      expect(
        within(
          screen.getByRole('group', { name: 'String direction' }),
        ).getByRole('button', { name: '1→6' }),
      ).toHaveAttribute('aria-pressed', 'true');

      await fireEvent.click(
        within(screen.getByRole('group', { name: 'Sweep pattern' })).getByRole(
          'button',
          { name: 'Anti-pattern' },
        ),
      );
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'String direction' }),
        ).getByRole('button', { name: 'Shuffle' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );
      expect(
        screen.getByText(/Anti-pattern sweep \(Shuffle\)/),
      ).toBeInTheDocument();

      // Exit to LearnHub resets overrides, so direct Practice returns to 4ths + 1→6.
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      expect(screen.getByText(/4ths · Find .+ \(1→6\)/)).toBeInTheDocument();
      await fireEvent.click(
        screen.getByRole('button', { name: 'End guided session' }),
      );

      // Complete an available Ch 9 session with overrides and assert Practice again preserves them.
      firstRender.unmount();
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {},
          testedOutChapterIds: [],
          unlockedChapterIds: [
            'fret-landmarks',
            'string-6-naturals',
            'string-1-mirror',
            'string-5-naturals',
            'string-4-octaves',
            'string-3-octaves',
            'string-2-naturals',
            'full-neck-naturals',
          ],
          seenLessonChapterIds: ['full-neck-naturals'],
          totalSessionsCompleted: 0,
          updatedAtMs: Date.now(),
        }),
      );
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.lesson-btn') as HTMLButtonElement,
      );
      await fireEvent.click(
        within(screen.getByRole('group', { name: 'Sweep pattern' })).getByRole(
          'button',
          { name: 'Anti-pattern' },
        ),
      );
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'String direction' }),
        ).getByRole('button', { name: 'Shuffle' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );
      for (let i = 0; i < 18; i += 1) {
        await fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        if (screen.queryByRole('button', { name: 'Continue' })) {
          await fireEvent.click(
            screen.getByRole('button', { name: 'Continue' }),
          );
        }
      }
      await fireEvent.click(
        screen.getByRole('button', { name: 'Practice again' }),
      );
      expect(
        screen.getByText(/Anti-pattern sweep \(Shuffle\)/),
      ).toBeInTheDocument();
    } finally {
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('plays chord cues with chapter-unlock > milestone > clean-sweep priority, mid-session sweep timing, and miss/reveal suppression', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.2);
    const audioMod = await import('$lib/audio');
    const cueSpy = vi.spyOn(audioMod.AudioPlayer.prototype, 'playChordCue');
    const { getChapterById } = await import('$lib/progress');
    const buildOpenAnchorCards = () => {
      const now = Date.now();
      const cards: Record<string, unknown> = {};
      const ch1 = getChapterById('open-octaves')!;
      const ch2 = getChapterById('fret-landmarks')!;
      for (const pos of [...ch1.positions, ...ch2.positions]) {
        const isTargetLearning =
          (pos.stringNumber === 6 && (pos.fret === 5 || pos.fret === 7)) ||
          (pos.stringNumber === 5 && pos.fret === 5);
        for (const mode of ['find-fret', 'name-note'] as const) {
          const key = `${mode}:${pos.stringNumber}:${pos.fret}`;
          const learning = mode === 'find-fret' && isTargetLearning;
          cards[key] = {
            key,
            mode,
            position: pos,
            stabilityDays: learning ? 2 : 5,
            difficulty: 5,
            lastReviewMs: now,
            reps: learning ? 4 : 3,
            lapses: learning ? 1 : 0,
            ewmaResponseMs: 1_200,
            recentOutcomes: learning
              ? [true, true, true, false]
              : [true, true, true],
          };
        }
      }
      return cards;
    };

    try {
      // 1) Both chapter unlock (string-6-naturals) AND milestone (open-anchors) -> only chapter-unlock fires.
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: buildOpenAnchorCards(),
          testedOutChapterIds: [],
          unlockedChapterIds: [],
          seenLessonChapterIds: ['fret-landmarks'],
          totalSessionsCompleted: 0,
          updatedAtMs: Date.now(),
        }),
      );
      const first = render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Find' }),
      );
      await fireEvent.click(
        chapterCards()[1]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      const ch2Total = Number(/^0\/(\d+)$/.exec(sessionPill())?.[1]);
      for (let i = 0; i < ch2Total; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      expect(
        screen.getByRole('heading', { name: 'Session complete' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Unlocked chapters')).toBeInTheDocument();
      expect(screen.getByText('Milestones earned')).toBeInTheDocument();
      expect(cueSpy.mock.calls).toEqual([['chapter-unlock', 0.15]]);
      first.unmount();

      // 2) Milestone alone (string-6-naturals already unlocked) -> only milestone fires.
      cueSpy.mockClear();
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: buildOpenAnchorCards(),
          testedOutChapterIds: [],
          unlockedChapterIds: ['fret-landmarks', 'string-6-naturals'],
          seenLessonChapterIds: ['fret-landmarks'],
          totalSessionsCompleted: 0,
          updatedAtMs: Date.now(),
        }),
      );
      const second = render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Find' }),
      );
      await fireEvent.click(
        chapterCards()[1]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      const ch2SecondTotal = Number(/^0\/(\d+)$/.exec(sessionPill())?.[1]);
      for (let i = 0; i < ch2SecondTotal; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      expect(screen.getByText('Milestones earned')).toBeInTheDocument();
      expect(screen.queryByText('Unlocked chapters')).not.toBeInTheDocument();
      expect(cueSpy.mock.calls).toEqual([['milestone', 0.15]]);
      second.unmount();

      // 3) Ch 9 sweep (18 Find prompts = 3 rounds of 6): mid-session 0.22 cue + final 0.15 cue, no double-fire.
      const sweepSeed = {
        version: 1,
        cards: {},
        testedOutChapterIds: [],
        unlockedChapterIds: [
          'fret-landmarks',
          'string-6-naturals',
          'string-1-mirror',
          'string-5-naturals',
          'string-4-octaves',
          'string-3-octaves',
          'string-2-naturals',
          'full-neck-naturals',
          'bass-accidentals',
        ],
        seenLessonChapterIds: ['full-neck-naturals'],
        totalSessionsCompleted: 0,
        updatedAtMs: Date.now(),
      };
      cueSpy.mockClear();
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify(sweepSeed),
      );
      const third = render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Find' }),
      );
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      for (let i = 0; i < 5; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      expect(cueSpy).not.toHaveBeenCalled();
      // Prompt 6 completes round 0 cleanly: fires immediately with 0.22 offset.
      await answerGuidedPrompt(true);
      expect(cueSpy.mock.calls).toEqual([['clean-sweep', 0.22]]);
      await vi.advanceTimersByTimeAsync(900);
      expect(cueSpy).toHaveBeenCalledTimes(1);

      // Round 1 (prompts 7-12): clean round fires immediately on prompt 12 with 0.22 offset.
      for (let i = 6; i < 11; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      expect(cueSpy).toHaveBeenCalledTimes(1);
      await answerGuidedPrompt(true);
      expect(cueSpy.mock.calls).toEqual([
        ['clean-sweep', 0.22],
        ['clean-sweep', 0.22],
      ]);
      await vi.advanceTimersByTimeAsync(900);
      expect(cueSpy).toHaveBeenCalledTimes(2);

      // Round 2 (prompts 13-18): clean final round does not fire mid-feedback, fires 0.15 on completion.
      for (let i = 12; i < 17; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      expect(cueSpy).toHaveBeenCalledTimes(2);
      await answerGuidedPrompt(true);
      expect(cueSpy).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(900);
      expect(cueSpy.mock.calls).toEqual([
        ['clean-sweep', 0.22],
        ['clean-sweep', 0.22],
        ['clean-sweep', 0.15],
      ]);
      third.unmount();

      // 4a) Miss on prompt 6 suppresses mid-session cue.
      cueSpy.mockClear();
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify(sweepSeed),
      );
      const fourthMissMid = render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Find' }),
      );
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      for (let i = 0; i < 5; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      await answerGuidedPrompt(false);
      await vi.advanceTimersByTimeAsync(900);
      expect(cueSpy).not.toHaveBeenCalled();
      fourthMissMid.unmount();

      // 4b) Miss on final prompt suppresses completion cue.
      cueSpy.mockClear();
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify(sweepSeed),
      );
      const fourth = render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Find' }),
      );
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      for (let i = 0; i < 17; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      expect(cueSpy).toHaveBeenCalledTimes(2);
      await answerGuidedPrompt(false);
      await vi.advanceTimersByTimeAsync(900);
      expect(cueSpy).toHaveBeenCalledTimes(2);
      fourth.unmount();

      cueSpy.mockClear();
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify(sweepSeed),
      );
      const fifth = render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        within(
          screen.getByRole('group', { name: 'Session skill focus' }),
        ).getByRole('button', { name: 'Find' }),
      );
      await fireEvent.click(
        chapterCards()[8]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      for (let i = 0; i < 5; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
      }
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );
      expect(cueSpy).not.toHaveBeenCalled();
      fifth.unmount();
    } finally {
      cueSpy.mockRestore();
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('tracks dailyPractice from Free Play through Learn rhythm and treats dailyPractice-only saves as hasProgress', async () => {
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    const { toLocalDateKey } = await import('$lib/progress');
    const todayKey = toLocalDateKey(Date.now());
    try {
      const first = render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );
      const saved = JSON.parse(
        window.localStorage.getItem('fretdot:progress:v1') ?? '{}',
      );
      expect(saved.dailyPractice?.[todayKey]).toBe(1);

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      const rhythm = screen.getByRole('region', { name: 'Practice rhythm' });
      expect(rhythm).toHaveTextContent('1 day in the last 7');
      expect(rhythm).toHaveTextContent('1 day in 28');

      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reset progress' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Clear progress' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      expect(
        screen.getByRole('region', { name: 'Practice rhythm' }),
      ).toHaveTextContent('0 days in the last 7');
      expect(
        screen.getByRole('region', { name: 'Practice rhythm' }),
      ).toHaveTextContent('0 days in 28');
      first.unmount();

      // Seed ONLY dailyPractice to confirm hasProgress includes it.
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {},
          testedOutChapterIds: [],
          unlockedChapterIds: [],
          seenLessonChapterIds: [],
          totalSessionsCompleted: 0,
          dailyPractice: { [todayKey]: 3 },
          updatedAtMs: Date.now(),
        }),
      );
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      const resetBtn = screen.getByRole('button', { name: 'Reset progress' });
      expect(resetBtn).toBeEnabled();
      await fireEvent.click(resetBtn);
      await fireEvent.click(
        screen.getByRole('button', { name: 'Clear progress' }),
      );
      expect(
        screen.getByRole('button', { name: 'Reset progress' }),
      ).toBeDisabled();
    } finally {
      randSpy.mockRestore();
    }
  });

  it('refreshes rollingRhythm automatically across local midnight while the app stays open', async () => {
    vi.useFakeTimers();
    const lateNight = new Date(2026, 11, 22, 23, 59, 55, 0);
    vi.setSystemTime(lateNight);
    const { toLocalDateKey } = await import('$lib/progress');
    const dec22Key = toLocalDateKey(lateNight.getTime());
    window.localStorage.setItem(
      'fretdot:progress:v1',
      JSON.stringify({
        version: 1,
        cards: {},
        testedOutChapterIds: [],
        unlockedChapterIds: [],
        seenLessonChapterIds: [],
        totalSessionsCompleted: 0,
        dailyPractice: { [dec22Key]: 5 },
        updatedAtMs: lateNight.getTime(),
      }),
    );
    try {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      expect(
        screen.getByRole('img', {
          name: '4-week practice calendar: practiced today',
        }),
      ).toBeInTheDocument();

      // Advance past 00:00:01 on Dec 23 without visibilitychange or new attempts.
      await vi.advanceTimersByTimeAsync(7_000);
      expect(
        screen.getByRole('img', {
          name: '4-week practice calendar: not practiced yet today',
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('region', { name: 'Practice rhythm' }),
      ).toHaveTextContent('1 day in the last 7');
    } finally {
      vi.useRealTimers();
    }
  });

  it('completes a Tune-Up session without chapter subtitle or dimmed summary cells and restarts via Run another tune-up', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start tune-up' }),
      );
      expect(sessionPill()).toBe('0/12');

      for (let i = 0; i < 12; i += 1) {
        await answerGuidedPrompt(true);
        await vi.advanceTimersByTimeAsync(900);
        if (screen.queryByRole('button', { name: 'Continue' })) {
          await fireEvent.click(
            screen.getByRole('button', { name: 'Continue' }),
          );
        }
      }

      const summary = screen.getByRole('region', { name: 'Session summary' });
      expect(
        within(summary).getByRole('heading', { name: 'Tune-Up complete' }),
      ).toBeInTheDocument();
      expect(summary.querySelector('.chapter-sub')).toBeNull();
      expect(
        document.querySelectorAll('.cell[data-dimmed="true"]'),
      ).toHaveLength(0);

      await fireEvent.click(
        within(summary).getByRole('button', { name: 'Run another tune-up' }),
      );
      expect(
        screen.getByRole('heading', { name: "Today's Tune-Up" }),
      ).toBeInTheDocument();
      expect(sessionPill()).toBe('0/12');
    } finally {
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('transitions Learn heatmap cleanly from Name to Speed and displays speed pill in inspector', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );
      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));

      const filterGroup = screen.getByRole('group', {
        name: 'Heatmap skill filter',
      });
      await fireEvent.click(
        within(filterGroup).getByRole('button', { name: 'Name' }),
      );
      expect(
        screen.getByRole('button', { name: 'String 6, fret 3, Unseen' }),
      ).toBeInTheDocument();

      await fireEvent.click(
        within(filterGroup).getByRole('button', { name: 'Speed' }),
      );
      expect(
        screen.getByRole('list', { name: 'Recall speed legend' }),
      ).toBeInTheDocument();
      const speedCell = document.querySelector<HTMLButtonElement>(
        'button.cell[data-pos="6:3"]',
      )!;
      expect(speedCell).toHaveAttribute('data-speed');
      await fireEvent.click(speedCell);
      expect(
        screen
          .getByRole('region', { name: 'Fret mastery details' })
          .querySelector('.speed-pill'),
      ).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps wrong × marker side-by-side on correct retry and reveal in Free Play Find mode with active-string band', async () => {
    vi.useFakeTimers();
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      const { container } = render(App);

      // Explore mode has no active-string band.
      expect(container.querySelector('.active-string-band')).toBeNull();

      // Switch to Find (6:3 G): band appears on string 6.
      await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      const band = container.querySelector('.active-string-band');
      expect(band).toHaveAttribute('data-string', '6');

      // Wrong tap on 6:4 (G#): calm × without spoiling target.
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 4' }),
      );
      const wrongBtn = screen.getByRole('button', {
        name: 'String 6, fret 4, G#, Wrong',
      });
      expect(wrongBtn).toHaveAttribute('aria-pressed', 'false');
      expect(wrongBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'wrong',
      );
      expect(
        wrongBtn.querySelector('.marker svg.marker-cross'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('.marker[data-tone="revealed"]'),
      ).toBeNull();

      // Correct retry on 6:3 (G): keeps × side-by-side with green correct marker.
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 3' }),
      );
      expect(
        screen
          .getByRole('button', { name: 'String 6, fret 4, G#, Wrong' })
          .querySelector('.marker svg.marker-cross'),
      ).toBeInTheDocument();
      expect(
        screen
          .getByRole('button', { name: 'String 6, fret 3' })
          .querySelector('.marker'),
      ).toHaveAttribute('data-tone', 'correct');

      // Advancing clears both markers cleanly.
      await vi.advanceTimersByTimeAsync(900);
      expect(container.querySelector('.marker[data-tone="wrong"]')).toBeNull();
      expect(
        container.querySelector('.marker[data-tone="correct"]'),
      ).toBeNull();

      // Name mode removes the single-string band.
      await fireEvent.click(screen.getByRole('button', { name: 'Name' }));
      expect(container.querySelector('.active-string-band')).toBeNull();
    } finally {
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('keeps wrong × marker side-by-side on reveal and retry in Guided Session Find mode with localized es-MX labels', async () => {
    vi.useFakeTimers();
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
    try {
      const { container } = render(App);

      await fireEvent.click(screen.getByRole('button', { name: 'Learn' }));
      await fireEvent.click(
        chapterCards()[0]!.querySelector('.practice-btn') as HTMLButtonElement,
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Start session' }),
      );

      // First guided prompt is Find on string 6 fret 0 (E).
      expect(container.querySelector('.active-string-band')).toHaveAttribute(
        'data-string',
        '6',
      );

      // Wrong tap on 6:1 (F) then Reveal: × and outlined target ring stay side-by-side.
      await fireEvent.click(
        screen.getByRole('button', { name: 'String 6, fret 1' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reveal answer' }),
      );
      expect(
        screen
          .getByRole('button', { name: 'String 6, fret 1, F, Wrong' })
          .querySelector('.marker svg.marker-cross'),
      ).toBeInTheDocument();
      const targetBtn = screen.getByRole('button', {
        name: 'String 6, open, E, Target',
      });
      expect(targetBtn).toHaveAttribute('aria-pressed', 'false');
      expect(targetBtn.querySelector('.marker')).toHaveAttribute(
        'data-tone',
        'revealed',
      );

      // Switch to es-MX live and verify localized accessible labels.
      await fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Español (MX)' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Cerrar ajustes' }),
      );
      expect(
        screen.getByRole('button', {
          name: 'Cuerda 6, traste 1, F, Incorrecto',
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Cuerda 6, al aire, E, Objetivo' }),
      ).toBeInTheDocument();

      // Switch back to EN and test miss -> correct retry on next prompt.
      await fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
      await fireEvent.click(screen.getByRole('button', { name: 'English' }));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      await fireEvent.click(screen.getByRole('button', { name: 'Next' }));

      const promptText =
        screen.getByRole('region', { name: 'Practice prompt' }).textContent ??
        '';
      const match = /Find ([A-G]) on the (\d)/.exec(promptText);
      expect(match).not.toBeNull();
      const s = Number(match![2]) as GuitarStringNumber;
      const targetName = findFretButtonName(match![1]!, s);
      const wrongFret =
        NATURAL_LABELS[getNoteAt(s, 1).pitchClass] === match![1] ? 2 : 1;
      await fireEvent.click(
        screen.getByRole('button', { name: `String ${s}, fret ${wrongFret}` }),
      );
      await fireEvent.click(screen.getByRole('button', { name: targetName }));
      expect(
        container.querySelector(
          `button[data-pos="${s}:${wrongFret}"] .marker[data-tone="wrong"] svg.marker-cross`,
        ),
      ).toBeInTheDocument();
      expect(
        container.querySelector('.marker[data-tone="correct"]'),
      ).toBeInTheDocument();

      await vi.advanceTimersByTimeAsync(900);
      expect(container.querySelector('.marker[data-tone="wrong"]')).toBeNull();
      expect(
        container.querySelector('.marker[data-tone="correct"]'),
      ).toBeNull();
    } finally {
      randSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
