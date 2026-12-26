#!/usr/bin/env python3
"""Add the player-identity candidate to a copy of the live Firestore rules.
Usage: compose_rules.py LIVE.rules OUTPUT.rules
Never edits its input and never deploys. The input must be the rules actually
published in the target project, which may differ from this repository."""
import sys
from pathlib import Path
source, output = map(Path, sys.argv[1:3])
base = source.read_text()
fragment = (Path(__file__).parent / 'candidate.fragment.rules').read_text()
if source.resolve() == output.resolve() or output.name == 'firestore.rules':
    raise SystemExit('Write to a new file, not over the live rules.')
if any(name in base for name in ('blakeoutPlayerHistory', 'blakeoutSeatClaims', 'function piSelf')):
    raise SystemExit('These rules already contain the player-identity section.')
if any('=**}' in line.split('//')[0] for line in base.splitlines()):
    print('Warning: a recursive match exists. Check that it cannot open the new collections.', file=sys.stderr)
end = base.rstrip()
if not end.endswith('  }\n}'):
    raise SystemExit('Unexpected end of rules file; merge by hand.')
head = end[:end.rindex('}', 0, end.rindex('}'))].rstrip()
result = head + '\n\n' + fragment + '  }\n}\n'
assert result.startswith(head)
output.write_text(result)
print(f'Wrote {output} ({len(result)} bytes)')
