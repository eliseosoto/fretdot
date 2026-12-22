import {
  MAX_FRET,
  findLowerOctaveBridge,
  findNearestAnchor,
  getNoteAt,
  positionKey,
  type AnchorHint,
  type FretPosition,
  type PitchClass,
} from '$lib/music';
import type { DrillPrompt, FindFretPrompt, NameNotePrompt } from './types';

export type HalfStepPair = 'E-F' | 'B-C';

export type StructuralErrorHint =
  | { readonly kind: 'half-step'; readonly pair: HalfStepPair }
  | { readonly kind: 'octave-bridge'; readonly anchorPosition: FretPosition }
  | { readonly kind: 'gb-shift'; readonly anchorPosition: FretPosition };

const LANDMARK_FRETS_DEFAULT: readonly number[] = [0, 5, 7, MAX_FRET];
const LANDMARK_FRETS_STRING_2: readonly number[] = [0, 5, MAX_FRET];

function detectHalfStepPair(
  targetPc: PitchClass,
  wrongPc: PitchClass,
  includeSharpToNaturalUndershoot: boolean,
): HalfStepPair | null {
  if (
    (targetPc === 4 && wrongPc === 5) ||
    (targetPc === 5 && wrongPc === 4) ||
    (targetPc === 5 && wrongPc === 6) ||
    (includeSharpToNaturalUndershoot && targetPc === 6 && wrongPc === 5)
  ) {
    return 'E-F';
  }
  if (
    (targetPc === 11 && wrongPc === 0) ||
    (targetPc === 0 && wrongPc === 11) ||
    (targetPc === 0 && wrongPc === 1) ||
    (includeSharpToNaturalUndershoot && targetPc === 1 && wrongPc === 0)
  ) {
    return 'B-C';
  }
  return null;
}

/**
 * Classifies a wrong tap in "Find the fret" mode into an actionable structural
 * fretboard hint: half-step pair (`E–F` / `B–C`) takes priority when off by
 * one fret from a valid target, otherwise falls back to the lower-string octave
 * or G–B shift bridge on strings 4, 3, and 2.
 */
export function analyzeFindFretError(
  prompt: FindFretPrompt,
  tappedPosition: FretPosition,
  bounds?: { readonly minFret?: number; readonly maxFret?: number },
): StructuralErrorHint | null {
  if (
    tappedPosition.stringNumber !== prompt.position.stringNumber ||
    !Number.isInteger(tappedPosition.fret) ||
    tappedPosition.fret < 0 ||
    tappedPosition.fret > MAX_FRET
  ) {
    return null;
  }

  const tappedNote = getNoteAt(
    tappedPosition.stringNumber,
    tappedPosition.fret,
  );
  if (tappedNote.pitchClass === prompt.note.pitchClass) {
    return null;
  }

  const minFret = bounds
    ? Math.max(0, Math.min(bounds.minFret ?? 0, MAX_FRET))
    : 0;
  const maxFret = bounds
    ? Math.max(minFret, Math.min(bounds.maxFret ?? MAX_FRET, MAX_FRET))
    : MAX_FRET;

  const targetFrets: number[] = [prompt.position.fret];
  if (prompt.position.fret === 0 && maxFret >= MAX_FRET) {
    targetFrets.push(MAX_FRET);
  } else if (prompt.position.fret === MAX_FRET && minFret <= 0) {
    targetFrets.push(0);
  }

  const minFretDistance = Math.min(
    ...targetFrets.map((fret) => Math.abs(tappedPosition.fret - fret)),
  );
  if (minFretDistance === 1) {
    const pair = detectHalfStepPair(
      prompt.note.pitchClass,
      tappedNote.pitchClass,
      false,
    );
    if (pair) {
      return { kind: 'half-step', pair };
    }
  }

  const bridge = findLowerOctaveBridge(prompt.position);
  if (bridge) {
    return { kind: bridge.kind, anchorPosition: bridge.position };
  }

  return null;
}

/**
 * Classifies a wrong guess in "Name the note" mode into a structural hint:
 * half-step confusion (`E–F` / `B–C`) first, then lower-string octave or G–B
 * shift bridge on strings 4, 3, and 2.
 */
export function analyzeNameNoteError(
  prompt: NameNotePrompt,
  guessedPitchClass: PitchClass,
): StructuralErrorHint | null {
  if (guessedPitchClass === prompt.note.pitchClass) {
    return null;
  }

  const pair = detectHalfStepPair(
    prompt.note.pitchClass,
    guessedPitchClass,
    true,
  );
  if (pair) {
    return { kind: 'half-step', pair };
  }

  const bridge = findLowerOctaveBridge(prompt.position);
  if (bridge) {
    return { kind: bridge.kind, anchorPosition: bridge.position };
  }

  return null;
}

function nearestOtherLandmark(
  position: FretPosition,
  excludeTwin: boolean,
  bounds?: { readonly minFret?: number; readonly maxFret?: number },
): AnchorHint | null {
  const { stringNumber, fret } = position;
  if (!Number.isInteger(fret) || fret < 0 || fret > MAX_FRET) {
    return null;
  }

  const twin = excludeTwin
    ? fret === 0
      ? MAX_FRET
      : fret === MAX_FRET
        ? 0
        : null
    : null;
  const baseLandmarks =
    stringNumber === 2 ? LANDMARK_FRETS_STRING_2 : LANDMARK_FRETS_DEFAULT;
  const eligible = baseLandmarks.filter((f) => f !== fret && f !== twin);
  if (eligible.length === 0) {
    return null;
  }

  let candidates = eligible;
  if (bounds) {
    const min = Math.max(0, Math.min(bounds.minFret ?? 0, MAX_FRET));
    const max = Math.max(min, Math.min(bounds.maxFret ?? MAX_FRET, MAX_FRET));
    const inRange = eligible.filter((f) => f >= min && f <= max);
    if (inRange.length > 0) {
      candidates = inRange;
    }
  }

  let bestFret = candidates[0]!;
  let bestDistance = Math.abs(fret - bestFret);
  for (const candidate of candidates.slice(1)) {
    const distance = Math.abs(fret - candidate);
    // Strictly less breaks ties toward the lower fret.
    if (distance < bestDistance) {
      bestFret = candidate;
      bestDistance = distance;
    }
  }

  return {
    position: { stringNumber, fret: bestFret },
    relation: 'fret-landmark',
  };
}

/**
 * Resolves a non-spoiler reference anchor for the 2-miss "Show anchor" nudge.
 * Avoids highlighting the `0↔12` octave twin in "Find the fret" mode and avoids
 * duplicating an already-displayed lower-string error bridge.
 */
export function findAnchorForHint(
  prompt: DrillPrompt,
  options?: {
    readonly bounds?: { readonly minFret?: number; readonly maxFret?: number };
    readonly existingBridge?: FretPosition | null;
  },
): AnchorHint | null {
  const bounds = options?.bounds;
  const existingBridge = options?.existingBridge ?? null;
  const isFind = prompt.mode === 'find-fret';

  if (
    isFind &&
    (prompt.position.fret === 0 || prompt.position.fret === MAX_FRET)
  ) {
    return nearestOtherLandmark(prompt.position, true, bounds);
  }

  const anchor = findNearestAnchor(prompt.position, bounds);
  if (!anchor) {
    return null;
  }
  if (
    existingBridge &&
    positionKey(anchor.position) === positionKey(existingBridge)
  ) {
    return nearestOtherLandmark(prompt.position, true, bounds);
  }
  return anchor;
}
