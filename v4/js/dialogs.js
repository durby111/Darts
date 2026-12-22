/* In-page dialogs. The app never uses window.alert / confirm / prompt: they
   ignore the design, and embedded pages block them. Text is never markup. */

let queue = Promise.resolve();

function open({ title, message, confirmLabel = 'OK', cancelLabel = null, input = null }) {
    const run = () => new Promise(resolve => {
        const returnTo = document.activeElement;
        const dialog = document.createElement('dialog');
        dialog.className = 'ask';
        const form = document.createElement('form');
        form.method = 'dialog';
        const heading = document.createElement('h2');
        heading.textContent = title;
        form.append(heading);
        if (message) {
            const text = document.createElement('p');
            text.textContent = message;
            form.append(text);
        }
        let field = null;
        if (input) {
            const label = document.createElement('label');
            label.textContent = input.label;
            field = document.createElement('input');
            field.type = 'text';
            field.maxLength = 60;
            field.value = input.value || '';
            label.append(field);
            form.append(label);
        }
        const actions = document.createElement('div');
        actions.className = 'ask-actions';
        if (cancelLabel) {
            const cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.className = 'btn btn--quiet';
            cancel.textContent = cancelLabel;
            cancel.addEventListener('click', () => finish(false));
            actions.append(cancel);
        }
        const accept = document.createElement('button');
        accept.type = 'submit';
        accept.className = 'btn btn--go';
        accept.textContent = confirmLabel;
        actions.append(accept);
        form.append(actions);
        dialog.append(form);
        let settled = false;
        function finish(ok) {
            if (settled) return;
            settled = true;
            if (dialog.open && typeof dialog.close === 'function') dialog.close();
            dialog.remove();
            if (returnTo?.isConnected) returnTo.focus?.({ preventScroll: true });
            resolve(input ? (ok ? field.value.trim() : null) : ok);
        }
        form.addEventListener('submit', event => { event.preventDefault(); finish(true); });
        dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
        dialog.addEventListener('close', () => finish(false));
        document.body.append(dialog);
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
        (field || accept).focus({ preventScroll: true });
        field?.select();
    });
    // One dialog at a time: a second request waits for the first answer.
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
}

export function notify(message, title = 'Heads up') {
    return open({ title, message });
}

export function ask(message, { title = 'Are you sure?', confirmLabel = 'Continue', cancelLabel = 'Cancel' } = {}) {
    return open({ title, message, confirmLabel, cancelLabel });
}

export function askText(title, { label = 'Name', value = '', confirmLabel = 'Save' } = {}) {
    return open({ title, confirmLabel, cancelLabel: 'Cancel', input: { label, value } });
}
