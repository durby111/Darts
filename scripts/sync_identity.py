#!/usr/bin/env python3
"""Copy the shared player-identity modules from V4 into V2 and V3.
Each version caches only its own folder offline, so each needs its own copy.
--check fails if a copy differs. Run before release_versions.py."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'v4/js/identity'
pairs = [(f, ROOT / d / f.name) for f in sorted(SOURCE.glob('*.mjs')) for d in ('v2/dev/js/identity', 'v3/identity')]
pairs.append((ROOT / 'v4/js/identity-scorer.js', ROOT / 'v2/dev/js/identity-scorer.js'))
expected = {target for _, target in pairs}
extra = [f for d in ('v2/dev/js/identity', 'v3/identity') for f in (ROOT / d).glob('*') if f not in expected]
stale = [t for s, t in pairs if not t.exists() or t.read_bytes() != s.read_bytes()]
if '--check' in sys.argv:
    if stale or extra: raise SystemExit('Out of date: ' + ', '.join(str(t.relative_to(ROOT)) for t in stale + extra))
    print('Identity modules match in V2, V3 and V4')
else:
    for source, target in pairs:
        target.parent.mkdir(exist_ok=True)
        target.write_bytes(source.read_bytes())
    print(f'Copied {len(pairs)} files' + (f'; remove by hand: {extra}' if extra else ''))
