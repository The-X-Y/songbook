import time,json,os
fonts=json.dumps(['./fonts/'+f for f in sorted(os.listdir('dist/fonts'))])[1:-1]
open('dist/sw.js','w').write(open('src/sw.js').read().replace('__BUILD__',time.strftime('%Y%m%d%H%M')).replace('...__FONTS__',fonts))
