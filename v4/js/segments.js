/* Turns a short <select data-seg> into a row of buttons. The select stays in
   the page as the single source of truth, so setup, presets and saved games
   read and write exactly what they always did. */

export function initSegments(root = document) {
    root.querySelectorAll('select[data-seg]').forEach(select => {
        if (select.dataset.segReady) return;
        select.dataset.segReady = '1';
        select.classList.add('visually-hidden');
        select.tabIndex = -1;
        select.setAttribute('aria-hidden', 'true');
        const row = document.createElement('div');
        row.className = 'segs';
        row.dataset.segFor = select.id;
        row.setAttribute('role', 'group');
        const name = select.getAttribute('aria-label') || document.querySelector(`label[for="${select.id}"]`)?.textContent || '';
        if (name) row.setAttribute('aria-label', name.trim());
        select.after(row);
        let drawn = '';
        const render = () => {
            const state = [...select.options].map(o => [o.value, o.dataset.short || o.textContent, o.disabled, o.selected]);
            const key = JSON.stringify(state);
            if (key === drawn) return;
            drawn = key;
            const focused = row.contains(document.activeElement) ? document.activeElement.dataset.value : null;
            row.replaceChildren(...state.map(([value, text, disabled, selected]) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'seg' + (selected ? ' on' : '');
                button.dataset.value = value;
                button.textContent = text;
                button.disabled = disabled;
                button.setAttribute('aria-pressed', String(selected));
                return button;
            }));
            if (focused !== null) row.querySelector(`[data-value="${focused}"]`)?.focus({ preventScroll: true });
        };
        row.addEventListener('click', event => {
            const button = event.target.closest('[data-value]');
            if (!button || button.disabled || select.value === button.dataset.value) return;
            select.value = button.dataset.value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            render();
        });
        select.addEventListener('change', render);
        syncers.push(render);
        render();
    });
}

const syncers = [];
/* Presets write select.value directly, which fires no event. */
export function syncSegments() { syncers.forEach(render => render()); }
