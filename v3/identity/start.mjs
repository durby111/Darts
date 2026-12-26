// Everything a scorer needs to turn the feature on. Called only when the gate is open.
import { PLAYER_IDENTITY } from './config.mjs';
import { createOutbox } from './outbox.mjs';
import { createSessions } from './sessions.mjs';
import { createPlayers } from './players.mjs';
import { mountPanel } from './panel.mjs';

export function startIdentity(adapter) {
    let panel;
    const changed = failure => panel?.refresh(failure);
    const sessions = createSessions({ config: PLAYER_IDENTITY, hostname: location.hostname, onChange: changed });
    const players = createPlayers({ adapter, sessions, outbox: createOutbox(localStorage), onChange: changed });
    panel = mountPanel({ players, sessions, config: PLAYER_IDENTITY });
    window.addEventListener('online', () => sessions.list().forEach(({ uid }) => players.flush(uid).catch(() => {})));
    return { players, sessions, panel };
}
