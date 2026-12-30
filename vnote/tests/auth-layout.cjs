// 使用模拟会话和离线账号覆盖登录卡片的完整高度，不访问真实服务。
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')

async function run(){
  const browser=await chromium.launch({channel:'msedge',headless:true})
  try{
    const page=await browser.newPage()
    await page.addInitScript(()=>{
      const origin='http://192.168.1.10:8160'
      localStorage.setItem('vnote.server',origin)
      localStorage.setItem('vnote.last@'+origin,'example@example.com')
      window.__TAURI__={core:{invoke:async()=>({status:200,data:{}})}}
    })
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
    await page.locator('.gate .toggle').waitFor()
    async function check(label){
      for(const [width,height] of [[900,600],[900,640],[1024,700],[1200,701],[1280,761],[1280,850],[1536,1024]]){
        await page.setViewportSize({width,height})
        const ok=await page.evaluate(()=>{
          const doc=document.scrollingElement,box=document.querySelector('.gate').getBoundingClientRect()
          return doc.scrollHeight===innerHeight&&doc.scrollWidth===innerWidth&&
            box.top>=0&&box.bottom<=innerHeight&&Math.abs(box.top+box.bottom-innerHeight)<2
        })
        assert.ok(ok,label+' '+width+'×'+height)
      }
      console.log('PASS',label)
    }
    await check('登录')
    await page.click('.toggle')
    await check('注册')
    await page.click('.server')
    await check('服务器配置')
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
