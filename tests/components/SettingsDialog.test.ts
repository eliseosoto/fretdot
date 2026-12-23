import { fireEvent, render, screen } from '@testing-library/svelte';
import { createDefaultAudioRegistry } from '$lib/audio';
import { DEFAULT_DRILL_CONFIG, type DrillConfig } from '$lib/practice';
import SettingsDialog from '../../src/components/SettingsDialog.svelte';

const ENGINES = createDefaultAudioRegistry().list();
const FIRST_ENGINE = ENGINES[0];
if (!FIRST_ENGINE) {
  throw new Error('Expected at least one default audio engine.');
}

describe('SettingsDialog', () => {
  it('renders all preference sections and version info when open', () => {
    render(SettingsDialog, {
      open: true,
      localePreference: 'auto',
      notation: 'english',
      drillConfig: DEFAULT_DRILL_CONFIG,
      engines: ENGINES,
      activeEngineId: FIRST_ENGINE.id,
      muted: false,
      versionLabel: 'v0.1.0',
      buildSha: 'abc1234',
      onClose: vi.fn(),
      onChangeLocale: vi.fn(),
      onChangeNotation: vi.fn(),
      onChangeDrillConfig: vi.fn(),
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onResetDefaults: vi.fn(),
    });

    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    expect(screen.getByText('v0.1.0 · abc1234')).toBeInTheDocument();
    expect(screen.getByText(FIRST_ENGINE.label)).toBeInTheDocument();
    expect(screen.getByText(FIRST_ENGINE.description)).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'Interface language' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reset defaults' }),
    ).toBeVisible();
  });

  it('prevents deselecting the last active string', async () => {
    const onChangeDrillConfig = vi.fn();
    render(SettingsDialog, {
      open: true,
      localePreference: 'auto',
      notation: 'english',
      drillConfig: { ...DEFAULT_DRILL_CONFIG, strings: [6] },
      engines: ENGINES,
      activeEngineId: FIRST_ENGINE.id,
      muted: false,
      versionLabel: 'v0.1.0',
      buildSha: 'dev',
      onClose: vi.fn(),
      onChangeLocale: vi.fn(),
      onChangeNotation: vi.fn(),
      onChangeDrillConfig,
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onResetDefaults: vi.fn(),
    });

    const string6 = screen.getByRole('button', { name: 'String 6' });
    expect(string6).toBeDisabled();
    await fireEvent.click(string6);
    expect(onChangeDrillConfig).not.toHaveBeenCalled();
  });

  it('clamps fret range and relaxes Natural when a range has zero natural notes', async () => {
    const onChangeDrillConfig = vi.fn();
    const config: DrillConfig = {
      strings: [6, 5],
      minFret: 4,
      maxFret: 4,
      accidentals: 'all',
    };
    render(SettingsDialog, {
      open: true,
      localePreference: 'auto',
      notation: 'english',
      drillConfig: config,
      engines: ENGINES,
      activeEngineId: FIRST_ENGINE.id,
      muted: false,
      versionLabel: 'v0.1.0',
      buildSha: 'dev',
      onClose: vi.fn(),
      onChangeLocale: vi.fn(),
      onChangeNotation: vi.fn(),
      onChangeDrillConfig,
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onResetDefaults: vi.fn(),
    });

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveAttribute('aria-atomic', 'true');
    expect(status).toHaveTextContent('');
    expect(document.querySelector('p.notice')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Natural' }));
    expect(onChangeDrillConfig).toHaveBeenCalledWith({
      ...config,
      accidentals: 'all',
    });
    expect(status).toHaveTextContent('No natural notes in that range');
    expect(document.querySelector('p.notice')).toHaveTextContent(
      'No natural notes in that range',
    );
  });

  it('adjusts maxFret when minFret moves above it and handles language, reset, close, and native close event', async () => {
    const onChangeDrillConfig = vi.fn();
    const onChangeLocale = vi.fn();
    const onResetDefaults = vi.fn();
    const onClose = vi.fn();

    render(SettingsDialog, {
      open: true,
      localePreference: 'auto',
      notation: 'english',
      drillConfig: { ...DEFAULT_DRILL_CONFIG, minFret: 2, maxFret: 5 },
      engines: ENGINES,
      activeEngineId: FIRST_ENGINE.id,
      muted: false,
      versionLabel: 'v0.1.0',
      buildSha: 'dev',
      onClose,
      onChangeLocale,
      onChangeNotation: vi.fn(),
      onChangeDrillConfig,
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onResetDefaults,
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Español (MX)' }));
    expect(onChangeLocale).toHaveBeenCalledWith('es-MX');

    await fireEvent.change(screen.getByLabelText('From fret'), {
      target: { value: '8' },
    });
    expect(onChangeDrillConfig).toHaveBeenCalledWith({
      ...DEFAULT_DRILL_CONFIG,
      minFret: 8,
      maxFret: 8,
    });

    await fireEvent.click(
      screen.getByRole('button', { name: 'Reset defaults' }),
    );
    expect(onResetDefaults).toHaveBeenCalledOnce();

    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    await fireEvent.click(
      screen.getByRole('button', { name: 'Close settings' }),
    );
    expect(onClose).toHaveBeenCalledOnce();

    await fireEvent(dialog, new Event('close'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('requires two-step confirmation before resetting learning progress', async () => {
    const onResetProgress = vi.fn();
    const { rerender } = render(SettingsDialog, {
      open: true,
      localePreference: 'auto',
      notation: 'english',
      drillConfig: DEFAULT_DRILL_CONFIG,
      engines: ENGINES,
      activeEngineId: FIRST_ENGINE.id,
      muted: false,
      versionLabel: 'v0.1.0',
      buildSha: 'dev',
      practicedCount: 0,
      totalCells: 78,
      hasProgress: false,
      onClose: vi.fn(),
      onChangeLocale: vi.fn(),
      onChangeNotation: vi.fn(),
      onChangeDrillConfig: vi.fn(),
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onResetDefaults: vi.fn(),
      onResetProgress,
    });

    expect(
      screen.getByRole('button', { name: 'Reset progress' }),
    ).toBeDisabled();

    await rerender({ practicedCount: 12, hasProgress: true });
    expect(screen.getByText('12 of 78 frets tracked locally')).toBeVisible();

    await fireEvent.click(
      screen.getByRole('button', { name: 'Reset progress' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Clear all saved mastery history',
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onResetProgress).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Reset progress' }),
    ).toHaveFocus();

    await fireEvent.click(
      screen.getByRole('button', { name: 'Reset progress' }),
    );
    await fireEvent.click(
      screen.getByRole('button', { name: 'Clear progress' }),
    );
    expect(onResetProgress).toHaveBeenCalledOnce();
  });

  it('closes the native dialog element synchronously before invoking onClose', async () => {
    const events: string[] = [];
    let dialogOpenAtOnClose: boolean | null = null;
    const onClose = vi.fn(() => {
      events.push('onClose');
      dialogOpenAtOnClose = dialog.open;
    });
    render(SettingsDialog, {
      open: true,
      localePreference: 'auto',
      notation: 'english',
      drillConfig: DEFAULT_DRILL_CONFIG,
      engines: ENGINES,
      activeEngineId: FIRST_ENGINE.id,
      muted: false,
      versionLabel: 'v0.1.0',
      buildSha: 'dev',
      onClose,
      onChangeLocale: vi.fn(),
      onChangeNotation: vi.fn(),
      onChangeDrillConfig: vi.fn(),
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onResetDefaults: vi.fn(),
    });
    const dialog = screen.getByRole('dialog', {
      name: 'Settings',
    }) as HTMLDialogElement;
    const hadOwnClose = Object.hasOwn(dialog, 'close');
    const prevCloseDesc = Object.getOwnPropertyDescriptor(dialog, 'close');
    const closeSpy = vi.fn(() => {
      events.push('close');
      dialog.removeAttribute('open');
    });
    Object.defineProperty(dialog, 'close', {
      value: closeSpy,
      configurable: true,
    });
    try {
      await fireEvent.click(
        screen.getByRole('button', { name: 'Close settings' }),
      );
      expect(closeSpy).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
      expect(events).toEqual(['close', 'onClose']);
      expect(dialogOpenAtOnClose).toBe(false);
    } finally {
      if (hadOwnClose && prevCloseDesc) {
        Object.defineProperty(dialog, 'close', prevCloseDesc);
      } else {
        delete (dialog as { close?: unknown }).close;
      }
    }
  });
});
