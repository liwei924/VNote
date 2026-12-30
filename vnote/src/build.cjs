// 生成自包含的离线脚本，随包保留运行库的许可证。
const fs=require('node:fs')
const packages=require('../package-lock.json').packages
const notices=[]
for(const [dir,pkg] of Object.entries(packages)){
 if(!dir||pkg.dev)continue
 const license=fs.readdirSync(dir).find(name=>/^licen[cs]e(\..*)?$/i.test(name))
 if(!license)throw Error('缺少许可证 '+dir)
 notices.push(dir.split('node_modules/').pop()+' '+pkg.version+'\n'+fs.readFileSync(dir+'/'+license,'utf8').trim())
}
require('esbuild').buildSync({entryPoints:['src/editor.js'],bundle:true,globalName:'VEditor',minify:true,target:'chrome110',
 legalComments:'inline',outfile:'editor.js',footer:{js:'/*\n'+notices.join('\n\n').replaceAll('*/','* /')+'\n*/'}})
