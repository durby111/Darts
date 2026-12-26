#!/usr/bin/env python3
"""Generate the public version chooser, pickers, manifest and build IDs.
Run from any path; --check fails if generated release metadata is stale."""
import argparse, hashlib, html, json, re
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
REGISTRY = ROOT / 'scripts/version-registry.json'
configuration = json.loads(REGISTRY.read_text())
VERSIONS = configuration['versions']
DEFAULT = configuration['default']
ACTIVE = [v for v in VERSIONS if v['status'] == 'active']
RETIRED = [v for v in VERSIONS if v['status'] == 'retired']
assert any(v['id']==DEFAULT for v in ACTIVE)
assert ACTIVE and len({v['id'] for v in VERSIONS}) == len(VERSIONS)
assert len({v['path'] for v in VERSIONS}) == len(VERSIONS)
for v in VERSIONS:
    assert re.fullmatch(r'V[1-9][0-9]*', v['id']) and re.fullmatch(r'/(?:[a-zA-Z0-9_-]+/)*',v['path'])
    assert v['status'] in ('active','retired')
    if v['status']=='retired':
        assert re.fullmatch(r'archive/[a-zA-Z0-9_-]+',v['archive'])
parser=argparse.ArgumentParser()
parser.add_argument('--check', action='store_true')
args=parser.parse_args()
stale=[]
def put(path,text):
    if path.exists() and path.read_bytes()==text.encode(): return
    if args.check: stale.append(str(path.relative_to(ROOT)))
    else: path.write_text(text)
def picker(v, compact):
    parts=[]
    for x in ACTIVE:
        label=html.escape(x['id'])
        if compact:
            parts.append(f'<span class="blake-version" aria-current="page" aria-label="Version {label[1:]}">{label}</span>' if v==x else f'<a class="blake-version" href="{x["path"]}" aria-label="Version {label[1:]}, {html.escape(x["title"])}" aria-describedby="blakeVersionHint" title="Switch build · saves are separate">{label}</a>')
        else:
            parts.append(f'<span aria-current="page">{label}</span>' if v==x else f'<a href="{x["path"]}">{label}</a>')
    return (''.join(parts) if compact else ' '.join(parts))
cards=''.join(f'<a class="card" href="{v["path"]}"><strong>{v["id"]}</strong><span>{html.escape(v["title"])}</span><small>Open scorer →</small></a>' for v in ACTIVE)
notes=(', '.join(v['id'] for v in RETIRED)+' retired to the source repository.') if RETIRED else ''
landing=(ROOT/'scripts/version-landing.html').read_text().replace('<!-- ACTIVE_VERSIONS -->',cards).replace('<!-- RETIRED_NOTE -->',notes)
for v in RETIRED:
    target=ROOT/v['path'].strip('/')
    default = next(x['path'] for x in ACTIVE if x['id']==DEFAULT)
    # ES5: the recovery landing must work even if the modern scorer cannot.
    redirect = (f'<script>(function(){{if((location.pathname!=="/"&&location.pathname!=="/index.html")||/(?:^|[?&])choose=1(?:&|$)/.test(location.search))return;var root=document.documentElement,opened=false,scope=location.protocol+"//"+location.host+"/";root.setAttribute("data-default-opening","true");function open(){{if(opened)return;opened=true;try{{location.replace({json.dumps(default)})}}catch(e){{root.removeAttribute("data-default-opening")}}}}setTimeout(function(){{root.removeAttribute("data-default-opening")}},2000);try{{if(navigator.serviceWorker&&navigator.serviceWorker.getRegistrations){{setTimeout(open,500);navigator.serviceWorker.getRegistrations().then(function(regs){{for(var i=0;i<regs.length;i++)if(regs[i].scope===scope)return regs[i].unregister();return null}}).then(open,open)}}else open()}}catch(e){{open()}}}})();</script><style>html[data-default-opening] main{{visibility:hidden}}</style>' if v['path']=='/' else '')
    put(target/'index.html',landing.replace('<!-- DEFAULT_ROOT_REDIRECT -->',redirect))
    if (target/'sw.js').exists():put(target/'sw.js',(ROOT/'scripts/retired-worker.js').read_text())
public=[]
for v in VERSIONS:
    if v['status']=='retired':
        public.append(v); continue
    directory=ROOT/v['path'].strip('/')
    entry=directory/'index.html'
    page=entry.read_text()
    page=re.sub(r'<meta name="blakeout-version"[^>]+>\s*<meta name="blakeout-build"[^>]+>\s*<script defer src="release-check\.js[^"]*"></script>\s*','',page)
    if 'class="blake-versions"' in page:
        page=re.sub(r'(<div class="blake-versions">).*?(</div>)',lambda m:m[1]+picker(v,True)+m[2],page,count=1,flags=re.S)
    elif 'id="blakeoutVersions"' in page:
        page=re.sub(r'(<p id="blakeoutVersions"[^>]*>).*?(</p>)',lambda m:m[1]+'Version: '+picker(v,False)+' <a href="/guides/">Guides</a>'+m[2],page,count=1,flags=re.S)
    else: raise ValueError(f'No version picker on {entry}')
    main_script = 'app.mjs' if (directory/'app.mjs').exists() else 'js/app.js'
    page=re.sub(r'(src="'+re.escape(main_script)+r')(?:\?v=[^"]*)?"',r'\g<1>?v=BUILD"',page,count=1)
    stamp=f'<meta name="blakeout-version" content="{v["id"]}">\n<meta name="blakeout-build" content="BUILD">\n<script defer src="release-check.js?v=BUILD"></script>\n'
    page=page.replace('</head>',stamp+'</head>',1)
    checker=(ROOT/'scripts/release-check.js').read_text()
    worker=directory/'sw.js'
    sw=worker.read_text() if worker.exists() else ''
    if sw:
        sw=re.sub(r"(blakeout-public-v2-|blakeout-next-)[^']+'",r"\g<1>release-BUILD'",sw,count=1)
        sw=re.sub(r"\s*'\./release-check\.js\?v=[^']+',", '',sw,count=1)
        sw=re.sub(r"\s*'\./"+re.escape(main_script)+r"\?v=[^']+',", '',sw,count=1)
        sw=sw.replace('const ASSETS = [',"const ASSETS = [\n    './release-check.js?v=BUILD',",1)
        sw=sw.replace('const ASSETS = [',"const ASSETS = [\n    './"+main_script+"?v=BUILD',",1)
    h=hashlib.sha256()
    h.update(json.dumps(VERSIONS,sort_keys=True).encode())
    # All active Omni builds import this shared, public client configuration.
    h.update((ROOT/'js/firebase-config.js').read_bytes())
    for file in sorted(directory.rglob('*')):
        if not file.is_file() or file.name in ('index.html','sw.js','release-check.js') and file.parent==directory:continue
        h.update(str(file.relative_to(directory)).encode()+b'\0'+file.read_bytes()+b'\0')
    h.update(page.encode()+checker.encode()+sw.encode())
    build=h.hexdigest()[:16]
    put(entry,page.replace('content="BUILD"','content="'+build+'"').replace('release-check.js?v=BUILD','release-check.js?v='+build).replace(main_script+'?v=BUILD',main_script+'?v='+build))
    put(directory/'release-check.js',checker)
    if sw:put(worker,sw.replace('release-BUILD','release-'+build).replace('release-check.js?v=BUILD','release-check.js?v='+build).replace(main_script+'?v=BUILD',main_script+'?v='+build))
    public.append(dict(v,build=build))
put(ROOT/'release-registry.json',json.dumps({'schema':1,'default':DEFAULT,'versions':public},indent=2)+'\n')
if stale:raise SystemExit('Stale release metadata: '+', '.join(stale))
print('Release registry validated' if args.check else 'Release registry generated')
