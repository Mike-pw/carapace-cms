import asyncio, json
from playwright.async_api import async_playwright
B='http://127.0.0.1:8787'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1200, 'height': 900}, accept_downloads=True)
        await ctx.grant_permissions(['clipboard-read','clipboard-write'], origin=B)
        errs=[]
        def hook(pg):
            pg.on('console', lambda m: errs.append(m.text) if m.type in ('error','warning') else None)
            pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        # finder
        pg = await ctx.new_page(); hook(pg)
        await pg.goto(B+'/')
        for v in ['warm','zero','true']:
            await pg.locator(f'.finder input[value="{v}"]').check(force=True)
        print('FINDER:', (await pg.locator('[data-finder-result]').inner_text()).replace('\n',' | '))
        for v in ['chilled','light','true']:
            await pg.locator(f'.finder input[value="{v}"]').check(force=True)
        print('FINDER2:', (await pg.locator('[data-finder-result]').inner_text()).replace('\n',' | '))
        await pg.locator('[data-snow-toggle]').click()
        print('SNOW flakes:', await pg.locator('.flake').count(), await pg.locator('[data-snow-toggle]').inner_text())
        await pg.screenshot(path='/tmp/srv/home-finder.jpg', type='jpeg', quality=70)
        await pg.locator('[data-snow-toggle]').click()
        # recipes
        await pg.goto(B+'/cocktails/')
        await pg.click('[data-filter="zero"]')
        print('COUNT:', await pg.locator('[data-recipe-count]').inner_text(), 'visible cards:', await pg.locator('.recipe:visible').count())
        await pg.click('[data-filter="all"]')
        card = pg.locator('#mulled-wine')
        await card.locator('[data-step="1"]').click(click_count=5)
        await pg.click('[data-units="ml"]')
        print('MULLED x10 ml:', (await card.locator('.ingredients').inner_text()).replace('\n',' | '))
        hot = pg.locator('#hot-toddy')
        await hot.locator('[data-step="1"]').click(click_count=3)
        print('TODDY x4 ml:', (await hot.locator('.ingredients').inner_text()).replace('\n',' | '))
        await pg.click('[data-units="oz"]')
        print('TODDY x4 oz:', (await hot.locator('.ingredients').inner_text()).replace('\n',' | '))
        # planner
        await pg.goto(B+'/hosting/')
        print('PLANNER default:', (await pg.locator('[data-planner-result]').inner_text()).replace('\n',' | '))
        await pg.fill('input[name="guests"]','20'); await pg.fill('input[name="hours"]','4'); await pg.select_option('select[name="zero"]','0')
        print('PLANNER 20/4/none:', (await pg.locator('[data-planner-result]').inner_text()).replace('\n',' | '))
        await pg.screenshot(path='/tmp/srv/hosting.jpg', type='jpeg', quality=70, full_page=True)
        # shop
        await pg.goto(B+'/shopping-list/')
        for v in ['mulled-wine','hot-toddy','christmas-punch','cranberry-rosemary-spritz','maple-old-fashioned','spiced-apple-cider']:
            await pg.locator(f'.shop input[value="{v}"]').check()
        await pg.locator('.shop-row:has(input[value="mulled-wine"]) input[type=number]').fill('10')
        await pg.click('[data-shop-copy]')
        print('STATUS:', await pg.locator('[data-shop-status]').inner_text())
        print('CLIPBOARD:\n'+await pg.evaluate('navigator.clipboard.readText()'))
        async with pg.expect_download() as dl:
            await pg.click('[data-shop-download]')
        d = await dl.value
        path = await d.path()
        print('DOWNLOAD:', d.suggested_filename, len(open(path,encoding='utf-8').read()), 'chars')
        await pg.screenshot(path='/tmp/srv/shop.jpg', type='jpeg', quality=70, full_page=True)
        await pg.emulate_media(media='print')
        await pg.screenshot(path='/tmp/srv/shop-print.jpg', type='jpeg', quality=70, full_page=True)
        await pg.emulate_media(media='screen')
        await pg.reload()
        print('RESTORED picks:', await pg.locator('.shop-row.is-picked').count())
        # game
        await pg.goto(B+'/play/')
        await pg.screenshot(path='/tmp/srv/play-ready.jpg', type='jpeg', quality=70)
        await pg.click('[data-game-start]')
        await pg.keyboard.down('ArrowLeft'); await pg.wait_for_timeout(700); await pg.keyboard.up('ArrowLeft')
        for i in range(14):
            await pg.keyboard.down('ArrowRight' if i%2==0 else 'ArrowLeft'); await pg.wait_for_timeout(900); await pg.keyboard.up('ArrowRight' if i%2==0 else 'ArrowLeft')
        await pg.screenshot(path='/tmp/srv/play-mid.jpg', type='jpeg', quality=70)
        print('GAME hud:', (await pg.locator('.game-hud').inner_text()).replace('\n',' '))
        await pg.keyboard.press('p'); await pg.wait_for_timeout(200)
        print('PAUSED overlay:', (await pg.locator('[data-game-overlay]').inner_text()).replace('\n',' | '))
        print('ERRORS:', errs)
        await b.close()
asyncio.run(main())
