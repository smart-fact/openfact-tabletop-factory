"""Build a self-contained demo from this repository's routing logic and GLB."""
import os, subprocess, base64
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
modules = Path(os.environ.get('NODE_PATH','node_modules')).resolve()
os.environ['NODE_PATH']=str(modules)
subprocess.run([modules/'.bin/esbuild','live.js','--bundle','--minify','--outfile=dist/live.js'],check=True)
page=Path('template.html').read_text()
for path in [Path('../cad/LICENSE.txt'),modules/'three/LICENSE']:
    page+='<!--'+path.read_text()+'-->'
data=base64.b64encode(Path('../cad/models/pico-console.glb').read_bytes()).decode()
code=Path('dist/live.js').read_text().replace('</script','<\\/script')
Path('dist/index.html').write_text(page+'<script>const data="'+data+'"</script><script>'+code+'</script></html>')
