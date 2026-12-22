import '../js/theme.js';
const boot = document.querySelector('#localBoot');
try {
    await import('../js/brackets/page.js');
    boot.remove();
} catch (error) {
    boot.hidden = false;
    boot.textContent = `Tournaments could not be opened: ${error.message}`;
}
if ('serviceWorker' in navigator) {
    try { navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {}); } catch { /* works online without it */ }
}
