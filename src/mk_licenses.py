# makes licenses.json: every third-party component inside index.html with its full licence text.
# Run after the B-rep engine or Manifold is updated:  python3 src/mk_licenses.py <crates.txt> <crates folder> <texts folder>
#   crates.txt     one "name version licence" line per crate linked into the engine, from the SolidCraft folder:
#                  cargo tree -p mrtbrep --target wasm32-unknown-unknown -e normal --prefix none -f '{p} {l}'
#   crates folder  the unpacked crates (name-version/), texts folder: licence files of the parts that are not crates
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
listf, crates, texts = sys.argv[1:4]
T, items = [], []

def rd(*p):
    with open(os.path.join(*p), encoding='utf8') as f:
        return '\n'.join(x.rstrip() for x in f.read().replace('\r\n', '\n').strip('\n').split('\n'))
def txt(s):
    if s not in T: T.append(s)
    return T.index(s)
def add(group, name, ver, lic, url, *parts):
    items.append({'g': group, 'n': name, 'v': ver, 'l': lic, 'u': url, 't': [txt(p) for p in parts]})

apache = rd(texts, 'apache-2.0')
unt = rd(texts, 'untessellator')
add('app', 'Pico CSS', '2.1.1', 'MIT', 'https://picocss.com', rd(texts, 'pico'))
add('app', 'Manifold', '3.5.4', 'Apache-2.0', 'https://github.com/elalish/manifold',
    'Copyright The Manifold Authors.\n\nChanged for MeshExpert: the JavaScript loader and the wasm file are embedded in index.html as text, and network access (fetch) is switched off. The wasm file is the published one, unchanged.', apache)
add('app', 'Clipper2 (in Manifold)', '', 'BSL-1.0', 'https://github.com/AngusJohnson/Clipper2', rd(texts, 'clipper2'))
add('app', 'Emscripten runtime (in Manifold)', '', 'MIT OR NCSA', 'https://emscripten.org', rd(texts, 'emscripten'))
add('app', 'musl libc (in Manifold)', '', 'MIT', 'https://musl.libc.org', rd(texts, 'musl'))
add('app', 'LLVM libc++ / libc++abi (in Manifold)', '', 'Apache-2.0 WITH LLVM-exception', 'https://libcxx.llvm.org', rd(texts, 'libcxx'))
add('brep', 'solidcore', '', 'Apache-2.0', 'https://github.com/tangency-labs/solidcore', rd(texts, 'solidcore-notice'), apache)
add('brep', 'SolidCraft (kernel crates)', '0.69.0', 'MIT OR Apache-2.0', 'https://github.com/tangency-labs/solidcraft',
    'Changed for MeshExpert: crates/kernel-solidcore (faces_solid.rs, lib.rs) has an added function, solid_from_faces_or_bad; the change is in brep/solidcraft-kernel.patch. The SolidCraft name, logo and icons are not used.', rd(texts, 'solidcraft-mit'))
add('brep', 'Untessellator', '0.4.0', 'MIT', 'https://github.com/tangency-labs/solidcraft', unt)
add('brep', 'Rust standard library', '', 'MIT OR Apache-2.0', 'https://www.rust-lang.org', rd(texts, 'rust-mit'), apache)
for ln in open(listf, encoding='utf8'):
    n, v, l = ln.strip().split(' ', 2)
    d = os.path.join(crates, n + '-' + v)
    if not os.path.isdir(d): continue      # the workspace's own crates: listed above
    fs = sorted(os.listdir(d))
    pick = [f for f in fs if re.match(r'LICENSE-MIT|LICENSE(\.\w+)?$|LICENSE-UNICODE', f)]
    assert pick, d
    add('crate', n, v, l, 'https://crates.io/crates/' + n, *[rd(d, f) for f in pick])
with open(os.path.join(HERE, 'licenses.json'), 'w', encoding='utf8') as f:
    json.dump({'items': items, 'texts': T}, f, ensure_ascii=False, indent=0)
    f.write('\n')
print(len(items), 'components,', len(T), 'texts,', sum(map(len, T)), 'characters')
bad = [i['n'] + ' ' + i['l'] for i in items if re.search(r'GPL|SSPL|BUSL|CC-BY-N', i['l'])]
assert not bad, bad
