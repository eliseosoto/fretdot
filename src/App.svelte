<script lang="ts">
  import { APP_NAME, formatVersion } from '$lib/meta';
  import UpdateToast from './components/UpdateToast.svelte';

  const versionLabel = formatVersion(__APP_VERSION__);
</script>

<main class="shell">
  <section class="hero" aria-labelledby="app-title">
    <div class="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 64 64" width="64" height="64" fill="none">
        <rect width="64" height="64" rx="16" fill="#181b22" />
        <rect
          x="14"
          y="9"
          width="36"
          height="46"
          rx="4"
          fill="#222631"
          stroke="#363d4e"
          stroke-width="1.5"
        />
        <rect
          x="14"
          y="12"
          width="36"
          height="3"
          fill="#cbd5e1"
          opacity="0.9"
        />
        <line
          x1="14"
          y1="25"
          x2="50"
          y2="25"
          stroke="#475569"
          stroke-width="1.5"
        />
        <line
          x1="14"
          y1="37"
          x2="50"
          y2="37"
          stroke="#475569"
          stroke-width="1.5"
        />
        <line
          x1="14"
          y1="49"
          x2="50"
          y2="49"
          stroke="#475569"
          stroke-width="1.5"
        />
        <line
          x1="23"
          y1="9"
          x2="23"
          y2="55"
          stroke="#94a3b8"
          stroke-width="1.75"
        />
        <line
          x1="32"
          y1="9"
          x2="32"
          y2="55"
          stroke="#94a3b8"
          stroke-width="1.4"
        />
        <line
          x1="41"
          y1="9"
          x2="41"
          y2="55"
          stroke="#cbd5e1"
          stroke-width="1.1"
        />
        <circle cx="32" cy="31" r="8" fill="#f59e0b" opacity="0.24" />
        <circle cx="32" cy="31" r="5" fill="#f59e0b" />
      </svg>
    </div>

    <div class="title-group">
      <h1 id="app-title">{APP_NAME}</h1>
      <p class="tagline">Learn every note on the guitar fretboard</p>
    </div>

    <ul class="badges" aria-label="App status">
      <li class="badge badge-success">
        <span class="dot" aria-hidden="true"></span>
        Offline-ready PWA
      </li>
      <li class="badge">Standard tuning · Frets 0–12</li>
      <li class="badge badge-mono">{versionLabel}</li>
    </ul>
  </section>

  <section class="checkpoint" aria-labelledby="checkpoint-heading">
    <div class="checkpoint-header">
      <span class="milestone-tag">Milestone 1</span>
      <h2 id="checkpoint-heading">Walking skeleton live</h2>
    </div>
    <p class="checkpoint-copy">
      Installable shell, offline service worker, automated checks, and GitHub
      Pages deployment are wired up and ready to test on mobile and desktop.
    </p>

    <div class="divider"></div>

    <div class="next-step">
      <span class="next-label">Up next · Milestone 2</span>
      <p class="next-title">Interactive vertical fretboard (frets 0–12)</p>
      <p class="next-detail">
        Low E to high E chord-diagram layout with open strings above the nut and
        English / Solfège note feedback on tap.
      </p>
    </div>
  </section>
</main>

<UpdateToast />

<style>
  .shell {
    container-type: inline-size;
    width: 100%;
    max-width: 28rem;
    min-height: 100dvh;
    margin-inline: auto;
    padding: max(var(--space-8), env(safe-area-inset-top)) var(--space-5)
      max(var(--space-8), env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--space-6);
  }

  .hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: var(--space-5);
  }

  .brand-mark {
    display: grid;
    place-items: center;
    border-radius: 1rem;
    box-shadow: 0 12px 30px -12px oklch(78% 0.165 75 / 35%);
  }

  .title-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  h1 {
    font-size: 2.25rem;
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: var(--color-text);
  }

  .tagline {
    font-size: 1rem;
    line-height: 1.5;
    color: var(--color-text-muted);
    max-width: 22rem;
  }

  .badges {
    list-style: none;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
  }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.35rem 0.7rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    color: var(--color-text-muted);
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.2;
  }

  .badge-success {
    background: var(--color-success-soft);
    border-color: oklch(76% 0.15 150 / 32%);
    color: var(--color-success);
  }

  .badge-mono {
    font-family: var(--font-mono);
    font-weight: 500;
    color: var(--color-accent-strong);
    background: var(--color-accent-soft);
    border-color: oklch(78% 0.165 75 / 32%);
  }

  .dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: currentColor;
  }

  .checkpoint {
    padding: var(--space-5);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    box-shadow: var(--shadow-card);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .checkpoint-header {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .milestone-tag {
    font-family: var(--font-mono);
    font-size: 0.75rem;
    font-weight: 500;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-accent);
  }

  h2 {
    font-size: 1.125rem;
    line-height: 1.3;
    font-weight: 700;
    color: var(--color-text);
  }

  .checkpoint-copy {
    font-size: 0.9375rem;
    line-height: 1.55;
    color: var(--color-text-muted);
  }

  .divider {
    height: 1px;
    background: var(--color-border-subtle);
  }

  .next-step {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .next-label {
    font-family: var(--font-mono);
    font-size: 0.75rem;
    color: var(--color-text-subtle);
  }

  .next-title {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--color-text);
  }

  .next-detail {
    font-size: 0.875rem;
    line-height: 1.5;
    color: var(--color-text-muted);
  }

  @container (min-width: 24rem) {
    .checkpoint {
      padding: var(--space-6);
    }
  }
</style>
