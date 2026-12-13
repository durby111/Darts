/* Standalone feature pages share the scorer's saved presentation, without
   importing its settings modal, scoring engines, or any account providers. */
import './theme.js';
import { applyScoreAppearance } from './score-appearance.js';

applyScoreAppearance();
document.addEventListener('appearanceprofilechange', () => applyScoreAppearance());
