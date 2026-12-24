import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { getNoteAt } from '$lib/music';
import {
  DEFAULT_CURRICULUM_TRACK,
  advanceSessionPrompt,
  createEmptyProgressState,
  createGuidedSession,
  getChapterById,
  submitSessionAttempt,
  type GuidedSessionState,
  type SessionSummary,
} from '$lib/progress';
import MicroLessonCard from '../../src/components/MicroLessonCard.svelte';
import SessionBanner from '../../src/components/SessionBanner.svelte';
import SessionSummaryCard from '../../src/components/SessionSummaryCard.svelte';

describe('MicroLessonCard', () => {
  it('renders chapter takeaway, filtered role legend, preview chip, order/sweep controls, and callbacks', async () => {
    const ch6 = DEFAULT_CURRICULUM_TRACK.chapters[5]!;
    const onChangeFocus = vi.fn();
    const onChangeOrder = vi.fn();
    const onStart = vi.fn();
    const onBack = vi.fn();

    const { rerender: rerenderStandard, unmount: unmountStandard } = render(
      MicroLessonCard,
      {
        chapter: ch6,
        notation: 'english',
        sessionFocus: 'both',
        sessionOrder: 'auto',
        previewNote: null,
        onChangeFocus,
        onChangeOrder,
        onStart,
        onBack,
      },
    );

    const heading = screen.getByRole('heading', {
      name: 'D String (4th) via Octaves',
    });
    expect(heading).toHaveFocus();
    expect(screen.getByText('06')).toBeInTheDocument();

    const legend = screen.getByRole('list', { name: 'Highlight roles' });
    expect(within(legend).getByText('Anchor')).toBeInTheDocument();
    expect(within(legend).getByText('Octave')).toBeInTheDocument();
    expect(within(legend).queryByText('Target')).not.toBeInTheDocument();

    expect(
      screen.getByText('Tap any fret on the neck to hear it'),
    ).toBeInTheDocument();

    const orderGroup = screen.getByRole('group', { name: 'Session order' });
    await fireEvent.click(
      within(orderGroup).getByRole('button', { name: 'Blocked' }),
    );
    expect(onChangeOrder).toHaveBeenCalledWith('blocked');

    await fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(onChangeFocus).toHaveBeenCalledWith('find-fret');

    await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();

    await fireEvent.click(
      screen.getByRole('button', { name: 'Start session' }),
    );
    expect(onStart).toHaveBeenCalledOnce();

    await rerenderStandard({ previewNote: getNoteAt(4, 5) });
    expect(screen.getByText('4th string · Fret 5')).toBeInTheDocument();
    expect(screen.getByText('G')).toBeInTheDocument();
    await rerenderStandard({ sessionFocus: 'find-fret' });
    expect(
      screen.queryByRole('group', { name: 'Session order' }),
    ).not.toBeInTheDocument();
    unmountStandard();

    // Chapter 9 sweep chapter shows Sweep pattern and String direction controls.
    const ch9 = DEFAULT_CURRICULUM_TRACK.chapters[8]!;
    const onChangeSweepPattern = vi.fn();
    const onChangeSweepDirection = vi.fn();
    const { rerender: rerenderSweep } = render(MicroLessonCard, {
      chapter: ch9,
      notation: 'english',
      sessionFocus: 'both',
      sweepPattern: 'one-note',
      sweepDirection: 'ascending',
      previewNote: null,
      onChangeFocus: vi.fn(),
      onChangeSweepPattern,
      onChangeSweepDirection,
      onStart: vi.fn(),
      onBack: vi.fn(),
    });
    expect(
      screen.queryByRole('group', { name: 'Session order' }),
    ).not.toBeInTheDocument();
    await fireEvent.click(
      within(screen.getByRole('group', { name: 'Sweep pattern' })).getByRole(
        'button',
        { name: '4ths' },
      ),
    );
    expect(onChangeSweepPattern).toHaveBeenCalledWith('circle-of-fourths');
    await fireEvent.click(
      within(screen.getByRole('group', { name: 'String direction' })).getByRole(
        'button',
        { name: '1→6' },
      ),
    );
    expect(onChangeSweepDirection).toHaveBeenCalledWith('descending');
    await rerenderSweep({ sessionFocus: 'name-note' });
    expect(
      screen.queryByRole('group', { name: 'Sweep pattern' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: 'String direction' }),
    ).not.toBeInTheDocument();
  });
});

describe('SessionBanner', () => {
  it('shows block progress, mute/end actions, and auto-focuses Continue on block transition', async () => {
    const ch3 = DEFAULT_CURRICULUM_TRACK.chapters[2]!;
    const baseSession = createGuidedSession({
      kind: 'test-out',
      chapter: ch3,
      focus: 'both',
      orderPreference: 'blocked',
      progress: createEmptyProgressState(),
      nowMs: 1_000,
      random: () => 0.2,
    });

    const onToggleMute = vi.fn();
    const onExit = vi.fn();
    const onContinueBlock = vi.fn();
    const progress = createEmptyProgressState();

    const { rerender } = render(SessionBanner, {
      session: baseSession,
      chapterTitle: 'Low E String (6th)',
      notation: 'english',
      muted: false,
      onToggleMute,
      onExit,
      onContinueBlock,
    });

    expect(
      screen.getByRole('heading', { name: 'Test out: Low E String (6th)' }),
    ).toHaveFocus();
    expect(screen.getByText('Block 1/2 · Find')).toBeInTheDocument();
    expect(screen.getByText(/80% accuracy to unlock/)).toBeInTheDocument();
    expect(screen.getByText('0/10')).toBeInTheDocument();
    expect(screen.getByText('0 of 10 prompts done')).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Mute sound' }));
    expect(onToggleMute).toHaveBeenCalledOnce();

    await fireEvent.click(
      screen.getByRole('button', { name: 'End guided session' }),
    );
    expect(onExit).toHaveBeenCalledOnce();

    // Drive the real session reducer through the first block (5 prompts).
    let transitioned: GuidedSessionState = baseSession;
    while (!transitioned.blockTransitionPending) {
      transitioned = advanceSessionPrompt(transitioned, progress, {
        nowMs: 1_000,
        random: () => 0.2,
      });
    }
    expect(transitioned.completedPrompts).toBe(5);
    await rerender({ session: transitioned });

    const continueBtn = screen.getByRole('button', { name: 'Continue' });
    expect(continueBtn).toHaveFocus();
    expect(screen.getByText('Block 1 complete')).toBeInTheDocument();
    expect(screen.getByText(/Next up: Name/)).toBeInTheDocument();
    expect(continueBtn).toHaveAccessibleDescription(
      /Block 1 complete.*Next up: Name.*5 prompts remaining/,
    );
    expect(screen.getByText('5 of 10 prompts done')).toBeInTheDocument();
    await fireEvent.click(continueBtn);
    expect(onContinueBlock).toHaveBeenCalledOnce();
  });

  it('displays interleaved Mixed subtitle and direction/pattern-aware Chapter 9 sweep strips', async () => {
    const ch3 = DEFAULT_CURRICULUM_TRACK.chapters[2]!;
    const mixed = createGuidedSession({
      kind: 'test-out',
      chapter: ch3,
      focus: 'both',
      progress: createEmptyProgressState(),
      nowMs: 1_000,
      random: () => 0,
    });
    expect(mixed.order).toBe('interleaved');
    const mixedView = render(SessionBanner, {
      session: mixed,
      chapterTitle: 'Low E String (6th)',
      notation: 'english',
      muted: false,
      onToggleMute: vi.fn(),
      onExit: vi.fn(),
      onContinueBlock: vi.fn(),
    });
    expect(screen.getByText(/Mixed · Find/)).toBeInTheDocument();
    mixedView.unmount();

    const ch9 = DEFAULT_CURRICULUM_TRACK.chapters[8]!;
    const descFourths = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'find-fret',
      sweepPattern: 'circle-of-fourths',
      sweepDirection: 'descending',
      progress: createEmptyProgressState(),
      nowMs: 1_000,
      random: () => 0.1,
    });
    const advanced = advanceSessionPrompt(
      descFourths,
      createEmptyProgressState(),
      { nowMs: 1_000, random: () => 0.1 },
    );
    const { container, unmount } = render(SessionBanner, {
      session: advanced,
      chapterTitle: 'Full-Neck Naturals',
      notation: 'english',
      muted: false,
      onToggleMute: vi.fn(),
      onExit: vi.fn(),
      onContinueBlock: vi.fn(),
    });

    expect(screen.getByText(/4ths · Find .+ \(1→6\)/)).toBeInTheDocument();
    const dots = Array.from(container.querySelectorAll('.sweep-dot'));
    expect(dots.map((d) => d.textContent?.trim())).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    expect(dots[0]).toHaveAttribute('data-state', 'done');
    expect(dots[1]).toHaveAttribute('data-state', 'active');
    expect(dots[2]).toHaveAttribute('data-state', 'pending');
    expect(screen.getByText(/1 of 6 strings done/)).toBeInTheDocument();
    unmount();

    const anti = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'find-fret',
      sweepPattern: 'anti-pattern',
      sweepDirection: 'shuffled',
      progress: createEmptyProgressState(),
      nowMs: 1_000,
      random: (() => {
        const seq = [0.42, 0.13, 0.77, 0.25, 0.91, 0.08, 0.64];
        let idx = 0;
        return () => seq[idx++ % seq.length] ?? 0.3;
      })(),
    });
    let antiProg = createEmptyProgressState();
    let antiCur = anti;
    for (let step = 0; step < 2; step += 1) {
      const p = antiCur.currentPrompt!;
      const ans = submitSessionAttempt(
        antiCur,
        {
          promptId: p.id,
          mode: 'find-fret',
          targetPosition: p.position,
          targetPitchClass: p.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: 900,
          timestampMs: 2_000 + step * 1_000,
          tappedPosition: p.position,
        },
        antiProg,
      );
      antiProg = ans.progress;
      antiCur = advanceSessionPrompt(ans.session, antiProg, {
        nowMs: 2_000 + step * 1_000,
        random: () => 0.2,
      });
    }
    const antiView = render(SessionBanner, {
      session: antiCur,
      chapterTitle: 'Full-Neck Naturals',
      notation: 'english',
      muted: false,
      onToggleMute: vi.fn(),
      onExit: vi.fn(),
      onContinueBlock: vi.fn(),
    });
    expect(
      screen.getByText(/Anti-pattern sweep \(Shuffle\)/),
    ).toBeInTheDocument();
    const shuffledDots = Array.from(
      antiView.container.querySelectorAll('.sweep-dot'),
    );
    expect(shuffledDots.map((d) => d.textContent?.trim())).toEqual(
      antiCur.activeSweepEntry!.stringOrder.map(String),
    );
    expect(
      shuffledDots.filter((d) => d.getAttribute('data-state') === 'done'),
    ).toHaveLength(2);
    expect(
      shuffledDots.filter((d) => d.getAttribute('data-state') === 'active'),
    ).toHaveLength(1);
    expect(
      shuffledDots.filter((d) => d.getAttribute('data-state') === 'pending'),
    ).toHaveLength(3);
    antiView.unmount();

    // Re-ask inside a sweep hides .sweep-strip; resuming restores it.
    let reaskProg = createEmptyProgressState();
    let reaskCur = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'find-fret',
      sweepPattern: 'circle-of-fourths',
      sweepDirection: 'ascending',
      progress: reaskProg,
      nowMs: 1_000,
      random: () => 0.1,
    });
    const firstP = reaskCur.currentPrompt!;
    const missed = submitSessionAttempt(
      reaskCur,
      {
        promptId: firstP.id,
        mode: 'find-fret',
        targetPosition: firstP.position,
        targetPitchClass: firstP.note.pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: 1_000,
        tappedPosition: {
          stringNumber: firstP.position.stringNumber,
          fret: (firstP.position.fret + 1) % 12,
        },
      },
      reaskProg,
    );
    reaskProg = missed.progress;
    reaskCur = advanceSessionPrompt(missed.session, reaskProg, {
      random: () => 0.1,
    });
    while (!reaskCur.currentPromptIsReask && reaskCur.currentPrompt) {
      const p = reaskCur.currentPrompt;
      const ok = submitSessionAttempt(
        reaskCur,
        {
          promptId: p.id,
          mode: 'find-fret',
          targetPosition: p.position,
          targetPitchClass: p.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: 800,
          timestampMs: 2_000,
          tappedPosition: p.position,
        },
        reaskProg,
      );
      reaskProg = ok.progress;
      reaskCur = advanceSessionPrompt(ok.session, reaskProg, {
        random: () => 0.1,
      });
    }
    expect(reaskCur.currentPromptIsReask).toBe(true);
    const reaskView = render(SessionBanner, {
      session: reaskCur,
      chapterTitle: 'Full-Neck Naturals',
      notation: 'english',
      muted: false,
      onToggleMute: vi.fn(),
      onExit: vi.fn(),
      onContinueBlock: vi.fn(),
    });
    expect(reaskView.container.querySelector('.sweep-strip')).toBeNull();
    // Advance past re-ask -> sweep strip returns.
    const resumed = advanceSessionPrompt(reaskCur, reaskProg, {
      random: () => 0.1,
    });
    await reaskView.rerender({ session: resumed });
    expect(reaskView.container.querySelector('.sweep-strip')).not.toBeNull();
    reaskView.unmount();

    // Round 0 -> Round 1 resets dot progress to 0 of 6 strings done and updates 4ths note.
    let roundProg = createEmptyProgressState();
    let roundCur = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'find-fret',
      sweepPattern: 'circle-of-fourths',
      sweepDirection: 'ascending',
      progress: roundProg,
      nowMs: 1_000,
      random: () => 0,
    });
    const round0Pc = roundCur.currentPrompt!.note.pitchClass;
    for (let i = 0; i < 6; i += 1) {
      const p = roundCur.currentPrompt!;
      const ok = submitSessionAttempt(
        roundCur,
        {
          promptId: p.id,
          mode: 'find-fret',
          targetPosition: p.position,
          targetPitchClass: p.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: 800,
          timestampMs: 2_000 + i * 1_000,
          tappedPosition: p.position,
        },
        roundProg,
      );
      roundProg = ok.progress;
      roundCur = advanceSessionPrompt(ok.session, roundProg, {
        random: () => 0,
      });
    }
    expect(roundCur.activeSweepEntry?.roundIndex).toBe(1);
    expect(roundCur.currentPrompt!.note.pitchClass).not.toBe(round0Pc);
    render(SessionBanner, {
      session: roundCur,
      chapterTitle: 'Full-Neck Naturals',
      notation: 'english',
      muted: false,
      onToggleMute: vi.fn(),
      onExit: vi.fn(),
      onContinueBlock: vi.fn(),
    });
    expect(screen.getByText(/0 of 6 strings done/)).toBeInTheDocument();
  });
});

describe('SessionSummaryCard', () => {
  it('renders passed test-out summary with unlocked chapters, level-ups, weakest chips, and Next CTA', async () => {
    const summary: SessionSummary = {
      kind: 'test-out',
      chapterId: 'string-6-naturals',
      totalPrompts: 10,
      firstTryCorrect: 9,
      accuracy: 0.9,
      medianResponseMs: 1400,
      testOutPassed: true,
      unlockedChapterIds: ['string-6-naturals', 'string-5-naturals'],
      leveledUp: [
        {
          position: { stringNumber: 6, fret: 0 },
          mode: 'find-fret',
          fromTier: 'unseen',
          toTier: 'learning',
        },
        {
          position: { stringNumber: 6, fret: 1 },
          mode: 'find-fret',
          fromTier: 'unseen',
          toTier: 'learning',
        },
        {
          position: { stringNumber: 6, fret: 3 },
          mode: 'find-fret',
          fromTier: 'unseen',
          toTier: 'learning',
        },
        {
          position: { stringNumber: 6, fret: 5 },
          mode: 'find-fret',
          fromTier: 'unseen',
          toTier: 'learning',
        },
        {
          position: { stringNumber: 6, fret: 7 },
          mode: 'find-fret',
          fromTier: 'unseen',
          toTier: 'learning',
        },
        {
          position: { stringNumber: 6, fret: 8 },
          mode: 'find-fret',
          fromTier: 'unseen',
          toTier: 'learning',
        },
        {
          position: { stringNumber: 6, fret: 10 },
          mode: 'find-fret',
          fromTier: 'unseen',
          toTier: 'learning',
        },
      ],
      weakestPositions: [{ stringNumber: 6, fret: 8 }],
    };
    const onSelectPosition = vi.fn();
    const onPrimaryAction = vi.fn();
    const onBackToLearn = vi.fn();

    const { container } = render(SessionSummaryCard, {
      summary,
      chapterTitle: 'Low E String (6th)',
      primaryAction: {
        kind: 'next-chapter',
        chapter: DEFAULT_CURRICULUM_TRACK.chapters[4]!,
      },
      notation: 'english',
      selectedPosition: { stringNumber: 6, fret: 8 },
      onSelectPosition,
      onPrimaryAction,
      onBackToLearn,
    });

    expect(
      screen.getByRole('heading', { name: 'Chapter unlocked!' }),
    ).toHaveFocus();
    expect(screen.getByText('Passed')).toBeInTheDocument();
    expect(screen.getByText('9/10')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();
    expect(screen.getByText('1.4 s')).toBeInTheDocument();
    expect(
      screen.getByText(/Low E String \(6th\) · A String \(5th\)/),
    ).toBeInTheDocument();
    // Caps visible level-ups at 6 rows; the 7th (6:10) is dropped.
    const levelUpList = container.querySelector<HTMLElement>('.levelup-list')!;
    expect(within(levelUpList).getAllByRole('listitem')).toHaveLength(6);
    expect(within(levelUpList).queryByText(/Fret 10/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Mastery progress' }),
    ).toBeInTheDocument();

    const weakChips = container.querySelector<HTMLElement>('.weak-chips')!;
    const weakChip = within(weakChips).getByRole('button', {
      name: /6th string · Fret 8/,
    });
    expect(weakChip).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(weakChip);
    expect(onSelectPosition).toHaveBeenCalledWith({ stringNumber: 6, fret: 8 });

    await fireEvent.click(
      screen.getByRole('button', { name: 'Next: A String (5th)' }),
    );
    expect(onPrimaryAction).toHaveBeenCalledOnce();

    await fireEvent.click(
      screen.getByRole('button', { name: 'Back to Learn' }),
    );
    expect(onBackToLearn).toHaveBeenCalledOnce();
  });

  it('renders failed test-out summary with Retry test-out CTA', async () => {
    const summary: SessionSummary = {
      kind: 'test-out',
      chapterId: 'string-6-naturals',
      totalPrompts: 10,
      firstTryCorrect: 6,
      accuracy: 0.6,
      medianResponseMs: 2200,
      testOutPassed: false,
      unlockedChapterIds: [],
      leveledUp: [],
      weakestPositions: [],
    };
    const onPrimaryAction = vi.fn();

    render(SessionSummaryCard, {
      summary,
      chapterTitle: 'Low E String (6th)',
      primaryAction: {
        kind: 'retry-test-out',
        chapter: getChapterById('string-6-naturals')!,
      },
      notation: 'english',
      selectedPosition: null,
      onSelectPosition: vi.fn(),
      onPrimaryAction,
      onBackToLearn: vi.fn(),
    });

    expect(
      screen.getByRole('heading', { name: 'Not unlocked yet' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Needs 80%')).toBeInTheDocument();
    await fireEvent.click(
      screen.getByRole('button', { name: 'Retry test-out' }),
    );
    expect(onPrimaryAction).toHaveBeenCalledOnce();
  });

  it('shows Practice again for a practice-chapter action', () => {
    const summary: SessionSummary = {
      kind: 'chapter',
      chapterId: 'full-chromatic',
      totalPrompts: 12,
      firstTryCorrect: 12,
      accuracy: 1,
      medianResponseMs: 1100,
      testOutPassed: null,
      unlockedChapterIds: [],
      leveledUp: [],
      weakestPositions: [],
    };

    render(SessionSummaryCard, {
      summary,
      chapterTitle: 'Full Chromatic Mastery',
      primaryAction: {
        kind: 'practice-chapter',
        chapter: getChapterById('full-chromatic')!,
      },
      notation: 'english',
      selectedPosition: null,
      onSelectPosition: vi.fn(),
      onPrimaryAction: vi.fn(),
      onBackToLearn: vi.fn(),
    });

    expect(
      screen.getByRole('button', { name: 'Practice again' }),
    ).toBeInTheDocument();
  });

  it('hides the primary button when there is nothing left to do', () => {
    const summary: SessionSummary = {
      kind: 'weak-spots',
      chapterId: null,
      totalPrompts: 12,
      firstTryCorrect: 12,
      accuracy: 1,
      medianResponseMs: 900,
      testOutPassed: null,
      unlockedChapterIds: [],
      leveledUp: [],
      weakestPositions: [],
    };

    render(SessionSummaryCard, {
      summary,
      chapterTitle: null,
      primaryAction: { kind: 'none' },
      notation: 'english',
      selectedPosition: null,
      onSelectPosition: vi.fn(),
      onPrimaryAction: vi.fn(),
      onBackToLearn: vi.fn(),
    });

    expect(
      screen.queryByRole('button', { name: 'Practice again' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Back to Learn' }),
    ).toBeInTheDocument();
  });

  it('renders tune-up banner and summary with speed delta, milestones, clickable level-ups, and repeat CTA', async () => {
    const tuneUpSession = createGuidedSession({
      kind: 'tune-up',
      focus: 'both',
      progress: createEmptyProgressState(),
      nowMs: 1_000,
      random: () => 0.1,
    });
    const bannerView = render(SessionBanner, {
      session: tuneUpSession,
      chapterTitle: null,
      notation: 'english',
      muted: false,
      onToggleMute: vi.fn(),
      onExit: vi.fn(),
      onContinueBlock: vi.fn(),
    });
    expect(
      screen.getByRole('heading', { name: "Today's Tune-Up" }),
    ).toBeInTheDocument();
    bannerView.unmount();

    const onSelectPosition = vi.fn();
    const onPrimaryAction = vi.fn();
    const { rerender } = render(SessionSummaryCard, {
      summary: {
        kind: 'tune-up',
        chapterId: 'open-octaves',
        totalPrompts: 12,
        firstTryCorrect: 11,
        accuracy: 11 / 12,
        medianResponseMs: 1_100,
        medianSpeedDeltaMs: -350,
        unlockedMilestoneIds: ['open-anchors'],
        leveledUp: [
          {
            position: { stringNumber: 6, fret: 0 },
            mode: 'find-fret',
            fromTier: 'learning',
            toTier: 'familiar',
          },
        ],
        weakestPositions: [],
        testOutPassed: null,
        unlockedChapterIds: [],
      },
      chapterTitle: 'Open Strings & 12th Fret',
      primaryAction: { kind: 'tune-up' },
      notation: 'english',
      selectedPosition: { stringNumber: 6, fret: 0 },
      onSelectPosition,
      onPrimaryAction,
      onBackToLearn: vi.fn(),
    });

    expect(
      screen.getByRole('heading', { name: 'Tune-Up complete' }),
    ).toBeInTheDocument();
    expect(screen.getByText('0.4 s faster')).toBeInTheDocument();
    expect(screen.getByText('Milestones earned')).toBeInTheDocument();
    expect(screen.getByText('Open anchors')).toBeInTheDocument();
    expect(
      screen.getByText('Tap a leveled-up fret to highlight it on the neck'),
    ).toBeInTheDocument();

    const levelUpBtn = screen.getByRole('button', {
      name: /E, 6th string · Open, Find, Learning to Familiar/,
    });
    expect(levelUpBtn).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(levelUpBtn);
    expect(onSelectPosition).toHaveBeenCalledWith({ stringNumber: 6, fret: 0 });

    await fireEvent.click(
      screen.getByRole('button', { name: 'Run another tune-up' }),
    );
    expect(onPrimaryAction).toHaveBeenCalledOnce();

    // Slower delta shows slower copy; data-faster toggles cleanly at ±50 boundaries.
    const fasterView = await rerender({
      summary: {
        kind: 'tune-up',
        chapterId: 'open-octaves',
        totalPrompts: 12,
        firstTryCorrect: 11,
        accuracy: 11 / 12,
        medianResponseMs: 1_100,
        medianSpeedDeltaMs: -50,
        unlockedMilestoneIds: ['open-anchors', 'b-string-fluent'],
        leveledUp: [],
        weakestPositions: [],
        testOutPassed: null,
        unlockedChapterIds: [],
      },
    });
    void fasterView;
    const fasterPill = document.querySelector('.speed-delta');
    expect(fasterPill).toHaveAttribute('data-faster', 'true');
    expect(fasterPill).toHaveTextContent('0.1 s faster');
    expect(
      screen.getByText('Open anchors · B-string fluency'),
    ).toBeInTheDocument();

    await rerender({
      summary: {
        kind: 'tune-up',
        chapterId: 'open-octaves',
        totalPrompts: 12,
        firstTryCorrect: 10,
        accuracy: 10 / 12,
        medianResponseMs: 1_700,
        medianSpeedDeltaMs: 50,
        leveledUp: [],
        weakestPositions: [],
        testOutPassed: null,
        unlockedChapterIds: [],
      },
    });
    const slowerPill = document.querySelector('.speed-delta');
    expect(slowerPill).toHaveAttribute('data-faster', 'false');
    expect(slowerPill).toHaveTextContent('0.1 s slower');

    for (const boundaryDelta of [-49, 49, null] as const) {
      await rerender({
        summary: {
          kind: 'tune-up',
          chapterId: 'open-octaves',
          totalPrompts: 12,
          firstTryCorrect: 10,
          accuracy: 10 / 12,
          medianResponseMs: 1_700,
          medianSpeedDeltaMs: boundaryDelta,
          leveledUp: [],
          weakestPositions: [],
          testOutPassed: null,
          unlockedChapterIds: [],
        },
      });
      expect(document.querySelector('.speed-delta')).toBeNull();
      expect(screen.queryByText(/faster|slower/)).not.toBeInTheDocument();
    }
  });

  it('renders chapter progress box with before/after familiar delta, learning bar, and unlock goal caption', async () => {
    const { rerender } = render(SessionSummaryCard, {
      summary: {
        kind: 'chapter',
        chapterId: 'open-octaves',
        totalPrompts: 12,
        firstTryCorrect: 12,
        accuracy: 1,
        medianResponseMs: 1_500,
        leveledUp: [],
        weakestPositions: [],
        testOutPassed: null,
        unlockedChapterIds: [],
        chapterProgress: {
          chapterId: 'open-octaves',
          totalPositions: 12,
          unlockTarget: 10,
          beforeFamiliarCount: 0,
          familiarCount: 6,
          learningCount: 6,
          fluentCount: 0,
          masteredCount: 0,
          nextChapterId: 'fret-landmarks',
          beforeNextChapterUnlocked: false,
          nextChapterUnlocked: false,
        },
      },
      chapterTitle: 'Open Strings & 12th Fret',
      primaryAction: {
        kind: 'practice-chapter',
        chapter: DEFAULT_CURRICULUM_TRACK.chapters[0]!,
      },
      notation: 'english',
      selectedPosition: null,
      onSelectPosition: vi.fn(),
      onPrimaryAction: vi.fn(),
      onBackToLearn: vi.fn(),
    });

    expect(screen.getByText('Chapter progress')).toBeInTheDocument();
    expect(screen.getByText('0 → 6/12 familiar')).toBeInTheDocument();
    expect(
      screen.getByText(
        '6 learning · 4 more familiar frets unlock Frets 5 & 7 Landmarks',
      ),
    ).toBeInTheDocument();
    const box = document.querySelector('.chapter-progress-box')!;
    expect(
      (box.querySelector('.meter-learning') as HTMLElement).style.width,
    ).toBe('100%');
    expect(
      (box.querySelector('.meter-familiar') as HTMLElement).style.width,
    ).toBe('50%');
    expect(box.querySelector('.meter-fluent')).toBeNull();
    expect(box.querySelector('.meter-mastered')).toBeNull();
    expect(box.querySelector('.meter-tick')).not.toBeNull();

    await rerender({
      summary: {
        kind: 'chapter',
        chapterId: 'open-octaves',
        totalPrompts: 12,
        firstTryCorrect: 12,
        accuracy: 1,
        medianResponseMs: 1_400,
        leveledUp: [],
        weakestPositions: [],
        testOutPassed: null,
        unlockedChapterIds: ['fret-landmarks'],
        chapterProgress: {
          chapterId: 'open-octaves',
          totalPositions: 12,
          unlockTarget: 10,
          beforeFamiliarCount: 6,
          familiarCount: 12,
          learningCount: 0,
          fluentCount: 0,
          masteredCount: 0,
          nextChapterId: 'fret-landmarks',
          beforeNextChapterUnlocked: false,
          nextChapterUnlocked: true,
        },
      },
    });
    expect(screen.getByText('6 → 12/12 familiar')).toBeInTheDocument();
    expect(screen.getByText('Chapter unlock goal reached')).toBeInTheDocument();
    expect(box.querySelector('.meter-learning')).toBeNull();
  });

  it('handles test-out, final chapter, already-unlocked replay, tune-up, lapse-to-0, and true 0-familiar start cleanly', async () => {
    const baseSummary = {
      chapterId: 'open-octaves',
      totalPrompts: 10,
      firstTryCorrect: 9,
      accuracy: 0.9,
      medianResponseMs: 1_500,
      leveledUp: [],
      weakestPositions: [],
      unlockedChapterIds: [],
    };
    const { rerender } = render(SessionSummaryCard, {
      summary: {
        ...baseSummary,
        kind: 'test-out',
        chapterId: 'string-6-naturals',
        testOutPassed: true,
        unlockedChapterIds: ['string-6-naturals'],
        chapterProgress: {
          chapterId: 'string-6-naturals',
          totalPositions: 8,
          unlockTarget: 7,
          beforeFamiliarCount: 0,
          familiarCount: 3,
          learningCount: 4,
          fluentCount: 0,
          masteredCount: 0,
          nextChapterId: 'string-1-mirror',
          beforeNextChapterUnlocked: false,
          nextChapterUnlocked: false,
        },
      },
      chapterTitle: 'Low E String (6th)',
      primaryAction: { kind: 'none' },
      notation: 'english',
      selectedPosition: null,
      onSelectPosition: vi.fn(),
      onPrimaryAction: vi.fn(),
      onBackToLearn: vi.fn(),
    });

    // Passed test-out hides unlock tick and unlock-goal copy, showing learning count only.
    const box = document.querySelector('.chapter-progress-box')!;
    expect(box.querySelector('.meter-tick')).toBeNull();
    expect(screen.getByText('0 → 3/8 familiar')).toBeInTheDocument();
    expect(screen.getByText('4 learning')).toBeInTheDocument();
    expect(
      within(box as HTMLElement).queryByText(
        /Chapter unlock goal reached|unlock/,
      ),
    ).not.toBeInTheDocument();

    // Final chapter (nextChapterId: null) reaching remaining === 0 omits unlock tick and goal-reached copy.
    await rerender({
      summary: {
        ...baseSummary,
        kind: 'chapter',
        chapterId: 'full-chromatic',
        testOutPassed: null,
        chapterProgress: {
          chapterId: 'full-chromatic',
          totalPositions: 78,
          unlockTarget: 63,
          beforeFamiliarCount: 60,
          familiarCount: 65,
          learningCount: 3,
          fluentCount: 0,
          masteredCount: 0,
          nextChapterId: null,
          beforeNextChapterUnlocked: false,
          nextChapterUnlocked: false,
        },
      },
      chapterTitle: 'Full Chromatic',
    });
    expect(box.querySelector('.meter-tick')).toBeNull();
    expect(screen.getByText('60 → 65/78 familiar')).toBeInTheDocument();
    expect(screen.getByText('3 learning')).toBeInTheDocument();
    expect(
      screen.queryByText('Chapter unlock goal reached'),
    ).not.toBeInTheDocument();

    // Already-unlocked replay omits unlock tick and goal-reached copy.
    await rerender({
      summary: {
        ...baseSummary,
        kind: 'chapter',
        testOutPassed: null,
        chapterProgress: {
          chapterId: 'open-octaves',
          totalPositions: 12,
          unlockTarget: 10,
          beforeFamiliarCount: 9,
          familiarCount: 9,
          learningCount: 2,
          fluentCount: 0,
          masteredCount: 0,
          nextChapterId: 'fret-landmarks',
          beforeNextChapterUnlocked: true,
          nextChapterUnlocked: true,
        },
      },
      chapterTitle: 'Open Strings & 12th Fret',
    });
    expect(box.querySelector('.meter-tick')).toBeNull();
    expect(screen.getByText('9/12 familiar')).toBeInTheDocument();
    expect(screen.getByText('2 learning')).toBeInTheDocument();
    expect(
      screen.queryByText('Chapter unlock goal reached'),
    ).not.toBeInTheDocument();

    // Tune-up (chapterTitle: null) includes the chapter title in the progress heading.
    await rerender({
      summary: {
        ...baseSummary,
        kind: 'tune-up',
        testOutPassed: null,
        chapterProgress: {
          chapterId: 'open-octaves',
          totalPositions: 12,
          unlockTarget: 10,
          beforeFamiliarCount: 0,
          familiarCount: 2,
          learningCount: 4,
          fluentCount: 0,
          masteredCount: 0,
          nextChapterId: 'fret-landmarks',
          beforeNextChapterUnlocked: false,
          nextChapterUnlocked: false,
        },
      },
      chapterTitle: null,
    });
    expect(
      screen.getByText('Chapter progress · Open Strings & 12th Fret'),
    ).toBeInTheDocument();

    // Lapse-to-0 keeps 0/12 familiar ratio and says "2 learning", NOT "2 started".
    await rerender({
      summary: {
        ...baseSummary,
        kind: 'chapter',
        testOutPassed: null,
        chapterProgress: {
          chapterId: 'open-octaves',
          totalPositions: 12,
          unlockTarget: 10,
          beforeFamiliarCount: 2,
          familiarCount: 0,
          learningCount: 2,
          fluentCount: 0,
          masteredCount: 0,
          nextChapterId: 'fret-landmarks',
          beforeNextChapterUnlocked: false,
          nextChapterUnlocked: false,
        },
      },
      chapterTitle: 'Open Strings & 12th Fret',
    });
    expect(screen.getByText('0/12 familiar')).toBeInTheDocument();
    expect(
      screen.getByText(
        '2 learning · 10 more familiar frets unlock Frets 5 & 7 Landmarks',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/started/)).not.toBeInTheDocument();

    // True 0-familiar start keeps 0/12 familiar ratio and says "6 started · ...".
    await rerender({
      summary: {
        ...baseSummary,
        kind: 'chapter',
        testOutPassed: null,
        chapterProgress: {
          chapterId: 'open-octaves',
          totalPositions: 12,
          unlockTarget: 10,
          beforeFamiliarCount: 0,
          familiarCount: 0,
          learningCount: 6,
          fluentCount: 0,
          masteredCount: 0,
          nextChapterId: 'fret-landmarks',
          beforeNextChapterUnlocked: false,
          nextChapterUnlocked: false,
        },
      },
      chapterTitle: 'Open Strings & 12th Fret',
    });
    expect(screen.getByText('0/12 familiar')).toBeInTheDocument();
    expect(
      screen.getByText(
        '6 started · 10 more familiar frets unlock Frets 5 & 7 Landmarks',
      ),
    ).toBeInTheDocument();
  });
});
