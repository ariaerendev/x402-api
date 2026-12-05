# Like make-deploy-mcp.py but gzip+base64 the bundle so the execute call stays under 1 MB.
import json, gzip, base64, re
full = open('deploy-mcp.js').read()
src = open('bundle/index.js').read()
b64 = base64.b64encode(gzip.compress(src.encode(), 9)).decode()
start = full.index('const code = ') ; end = full.index(';\nconst metadata')
dec = 'const code = await new Response(new Blob([Uint8Array.from(atob(%s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text()' % json.dumps(b64)
out = full[:start] + dec + full[end:]
open('deploy-gz.js','w').write(out); print(len(out))
