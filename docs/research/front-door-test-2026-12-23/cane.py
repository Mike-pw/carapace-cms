import asyncio
from playwright.async_api import async_playwright
B='http://127.0.0.1:8787'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for name, vp, scheme in (('desk', {'width':1280,'height':800}, 'dark'), ('phone', {'width':390,'height':800}, 'light')):
            ctx = await b.new_context(viewport=vp, color_scheme=scheme)
            pg = await ctx.new_page()
            errs=[]
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type in ('error','warning') else None)
            await pg.goto(B+'/cocktails/'); await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'/tmp/srv/cane-{name}-0.jpg', type='jpeg', quality=75, clip={'x':0,'y':0,'width':vp['width'],'height':400})
            spins=[]
            for i in range(3):
                await pg.mouse.wheel(0, 37); await pg.wait_for_timeout(250)
                spins.append(await pg.evaluate("document.documentElement.style.getPropertyValue('--spin')"))
                await pg.screenshot(path=f'/tmp/srv/cane-{name}-{i+1}.jpg', type='jpeg', quality=75, clip={'x':0,'y':0,'width':vp['width'],'height':400})
            await pg.mouse.wheel(0, 3000); await pg.wait_for_timeout(300)
            info = await pg.evaluate("({spin: document.documentElement.style.getPropertyValue('--spin'), y: scrollY, overflowX: document.documentElement.scrollWidth > innerWidth, pos: getComputedStyle(document.documentElement,'::before').position})")
            print(name, spins, info, errs)
            await ctx.close()
        await b.close()
asyncio.run(main())
