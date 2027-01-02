# Build ../index.html from the source files in this folder.
# Run: python3 src/build.py
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from light import light_css
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'index.html')

def r(p):
    with open(os.path.join(HERE, p), encoding='utf8') as f:
        return f.read()

core = r('core_base.js') + r('core_sketch.js') + r('core_dress.js') + r('core_seg.js') + r('core_dyna.js') + r('core_smooth.js') + r('core_sculpt.js') + r('core_curv.js') + r('core_ext.js') + r('core_qcut.js') + r('core_extra.js') + '}\n'
with open(os.path.join(HERE, 'core.js'), 'w', encoding='utf8') as f:
    f.write(core)
# styles: Pico in its own layer (lowest priority), then the theme, the app's own rules, the drawing workspace and the
# light theme made from those three (light.py; used when <html> has the class 'light')
styles = ('<style>\n@layer pico {\n' + r('vendor/pico.min.css') + '\n}\n</style>\n'
          '<style>\n' + r('theme.css') + '</style>\n'
          '<style>\n' + r('app.css') + '</style>\n'
          '<style>\n' + r('dws.css') + '</style>\n'
          '<style>\n' + light_css(r('theme.css') + r('app.css') + r('dws.css')) + '</style>\n')
import re, json
# licences: src/licenses.json (mk_licenses.py) goes into the app (Settings > About) and into THIRD-PARTY-LICENSES.txt
LIC = json.loads(r('licenses.json'))
LICJS = r('lic.js').replace('/*LICENSES*/null', json.dumps(LIC, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/').replace('<!--', '<\\!--'))
with open(os.path.join(HERE, '..', 'THIRD-PARTY-LICENSES.txt'), 'w', encoding='utf8') as f:
    f.write('Third-party software in MeshExpert (index.html)\n\n' + ''.join('  %s %s (%s)\n' % (i['n'], i['v'], i['l']) for i in LIC['items']).replace('  (', ' ('))
    for i in LIC['items']:
        f.write('\n' + '=' * 72 + '\n%s %s\nLicence: %s\n%s\n\n' % (i['n'], i['v'], i['l'], i['u']) + ('\n\n' + '-' * 72 + '\n\n').join(LIC['texts'][k] for k in i['t']) + '\n')
VER = re.search(r"const APP_VER = '([\d.]+)'", r('app2.js')).group(1)
out = (r('head.html').replace('<!--VER-->', VER).replace('<!--STYLES-->', styles) + '\n<script>\n/*CORE_BEGIN*/' + core + '/*CORE_END*/\n</script>\n\n'
       '<script>\n' + r('manifold_embed.js') + '</script>\n\n<script>\n' + r('brep_embed.js') + '</script>\n\n<script>\n' + r('app2.js').replace('/*MODEL*/', r('busy.js') + r('model.js') + r('feat.js') + r('brep.js') + r('geo.js') + r('sla.js') + r('rd.js') + r('seg.js') + r('m2s.js') + r('s2m.js') + r('dyna.js') + r('rad.js') + r('meas.js') + r('smooth.js') + r('msel.js') + r('sculpt.js') + r('qcut.js') + r('ext.js') + r('pat.js') + r('v6.js') + r('v6x.js') + r('mats.js') + r('fx.js') + r('shade.js') + r('dws.js') + r('dwupd.js') + r('dwsel.js') + r('dwexp.js') + r('sec.js') + r('stabs.js') + r('draw.js') + r('upd.js') + r('out.js') + r('keys.js') + LICJS) + '</script>\n</body>\n</html>\n')
with open(OUT, 'w', encoding='utf8') as f:
    f.write(out)
print(len(out), 'bytes ->', os.path.normpath(OUT))
with open(os.path.join(HERE, '..', 'version.txt'), 'w', encoding='utf8') as f:
    f.write(VER + '\n')
