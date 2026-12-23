import asyncio
from playwright.async_api import async_playwright
B='http://127.0.0.1:8787'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800}, color_scheme='dark', device_scale_factor=1, has_touch=True)
        pg = await ctx.new_page()
        errs=[]
        pg.on('console', lambda m: errs.append(m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        await pg.goto(B+'/cocktails/'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='/tmp/srv/m-cocktails.jpg', type='jpeg', quality=70, clip={'x':0,'y':0,'width':390,'height':1500}, full_page=True)
        await pg.goto(B+'/play/'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='/tmp/srv/m-play.jpg', type='jpeg', quality=70)
        await pg.goto(B+'/'); await pg.wait_for_timeout(300)
        await pg.locator('.finder input[value="sparkling"]').check(force=True)
        await pg.screenshot(path='/tmp/srv/m-home.jpg', type='jpeg', quality=70, clip={'x':0,'y':0,'width':390,'height':1500}, full_page=True)
        print('overflow-x:', await pg.evaluate('document.documentElement.scrollWidth > innerWidth'))
        print(errs)
        await b.close()
asyncio.run(main())
