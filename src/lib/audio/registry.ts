import { CleanToneEngine } from './cleanTone';
import { KarplusStrongEngine } from './karplusStrong';
import type { AudioEngine, AudioEngineInfo } from './types';

export class AudioEngineRegistry {
  private readonly engines = new Map<string, AudioEngine>();

  register(engine: AudioEngine): void {
    this.engines.set(engine.id, engine);
  }

  has(id: string): boolean {
    return this.engines.has(id);
  }

  get(id: string): AudioEngine | undefined {
    return this.engines.get(id);
  }

  list(): readonly AudioEngineInfo[] {
    return Array.from(this.engines.values(), (engine) => ({
      id: engine.id,
      label: engine.label,
      shortLabel: engine.shortLabel,
      description: engine.description,
    }));
  }

  disposeAll(): void {
    for (const engine of this.engines.values()) {
      engine.dispose?.();
    }
  }
}

export function createDefaultAudioRegistry(): AudioEngineRegistry {
  const registry = new AudioEngineRegistry();
  registry.register(new KarplusStrongEngine());
  registry.register(new CleanToneEngine());
  return registry;
}
