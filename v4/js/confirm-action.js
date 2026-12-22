import { ask } from './dialogs.js';

export function confirmAction(message, options = {}) {
    return ask(message, options);
}
