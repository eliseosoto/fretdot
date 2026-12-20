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
      micSensitivity: 0.55,
      versionLabel: 'v0.1.0',
      buildSha: 'abc1234',
      onClose: vi.fn(),
      onChangeLocale: vi.fn(),
      onChangeNotation: vi.fn(),
      onChangeDrillConfig: vi.fn(),
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onChangeMicSensitivity: vi.fn(),
      onResetDefaults: vi.fn(),
    });

    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    expect(screen.getByText('v0.1.0 · abc1234')).toBeInTheDocument();
    expect(screen.getByText(FIRST_ENGINE.label)).toBeInTheDocument();
    expect(screen.getByText(FIRST_ENGINE.description)).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'Interface language' }),
    ).toBeInTheDocument();
    expect(screen.getByText('55%')).toBeInTheDocument();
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
      micSensitivity: 0.55,
      versionLabel: 'v0.1.0',
      buildSha: 'dev',
      onClose: vi.fn(),
      onChangeLocale: vi.fn(),
      onChangeNotation: vi.fn(),
      onChangeDrillConfig,
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onChangeMicSensitivity: vi.fn(),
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
      micSensitivity: 0.55,
      versionLabel: 'v0.1.0',
      buildSha: 'dev',
      onClose: vi.fn(),
      onChangeLocale: vi.fn(),
      onChangeNotation: vi.fn(),
      onChangeDrillConfig,
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onChangeMicSensitivity: vi.fn(),
      onResetDefaults: vi.fn(),
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Natural' }));
    expect(onChangeDrillConfig).toHaveBeenCalledWith({
      ...config,
      accidentals: 'all',
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'No natural notes in that range',
    );
  });

  it('adjusts maxFret when minFret moves above it and handles language, sensitivity, reset, close, and native close event', async () => {
    const onChangeDrillConfig = vi.fn();
    const onChangeLocale = vi.fn();
    const onChangeMicSensitivity = vi.fn();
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
      micSensitivity: 0.55,
      versionLabel: 'v0.1.0',
      buildSha: 'dev',
      onClose,
      onChangeLocale,
      onChangeNotation: vi.fn(),
      onChangeDrillConfig,
      onSelectEngine: vi.fn(),
      onToggleMute: vi.fn(),
      onChangeMicSensitivity,
      onResetDefaults,
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Español (MX)' }));
    expect(onChangeLocale).toHaveBeenCalledWith('es-MX');

    await fireEvent.input(screen.getByRole('slider'), {
      target: { value: '0.8' },
    });
    expect(onChangeMicSensitivity).toHaveBeenCalledWith(0.8);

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

    await fireEvent.click(
      screen.getByRole('button', { name: 'Close settings' }),
    );
    expect(onClose).toHaveBeenCalledOnce();

    await fireEvent(
      screen.getByRole('dialog', { name: 'Settings' }),
      new Event('close'),
    );
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
