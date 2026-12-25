"""Build a self-contained walkthrough from three checked-out device repos."""
import sys, base64, gzip, json, os, subprocess
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
repos=Path(os.environ.get('OPENFACT_REPOS','../../..')).resolve()
deps=Path(os.environ.get('NODE_PATH','node_modules')).resolve()
os.environ['NODE_PATH']=str(deps)
subprocess.run([deps/'.bin/esbuild','live.js','--bundle','--minify','--outfile=dist/live.js'],check=True)
line='--line' in sys.argv
paths={'pico':Path('../cad/models/terminal.glb')}
if line:
    paths.update(dock=repos/'openfact-clipboard-dock/cad/models/dock-3.glb',
                 box=repos/'openfact-box-station/cad/models/station.glb')
models={key:base64.b64encode(gzip.compress(path.read_bytes(),compresslevel=5,mtime=0)).decode() for key,path in paths.items()}
script=Path('dist/live.js').read_text().replace('</script','<\\/script')
page=Path('template.html').read_text().replace('</html>','')
for path in [deps/'three/LICENSE']:
    page+='<!--'+path.read_text()+'-->'
Path('dist/factory.html' if line else 'dist/index.html').write_text(page+'<script>const models='+json.dumps(models)+'</script><script>'+script+'</script></html>')
