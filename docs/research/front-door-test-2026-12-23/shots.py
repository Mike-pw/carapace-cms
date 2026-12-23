import sys, asyncio
from playwright.async_api import async_playwright
pages = sys.argv[2:] or ['/', '/cocktails/', '/hosting/', '/shopping-list/', '/play/']
scheme = sys.argv[1]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1200, 'height': 900}, color_scheme=scheme)
        for path in pages:
            pg = await ctx.new_page()
            errs = []
            pg.on('console', lambda m: errs.append(m.text) if m.type in ('error','warning') else None)
            pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
            await pg.goto('http://127.0.0.1:8787' + path)
            await pg.wait_for_timeout(400)
            name = (path.strip('/') or 'home')
            await pg.screenshot(path=f'/tmp/srv/{name}-{scheme}.jpg', full_page=True, type='jpeg', quality=70)
            print(path, 'errors:', errs)
        await b.close()
asyncio.run(main())
