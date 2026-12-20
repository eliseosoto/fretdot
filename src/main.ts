import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './styles/global.css';
import './styles/tokens.css';

import { mount } from 'svelte';
import App from './App.svelte';
import { initPwa } from './state/pwa.svelte';

initPwa();

const target = document.getElementById('app');
if (!target) {
  throw new Error('Could not find #app mount element.');
}

mount(App, { target });
