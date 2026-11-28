import './theme-manager.js';

import {hydrate} from 'preact';
import {PageLayout} from './components/page-layout.jsx';

const app = document.getElementById('app');
if (app) {
  hydrate(<PageLayout />, app);
}
