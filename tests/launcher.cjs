const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { runInNewContext } = require('node:vm');
const { chromium } = require('playwright');

const testRoot = path.resolve(process.env.TSUKUYOMI_TEST_ROOT || path.join(__dirname, '..'));
const appDir = process.env.TSUKUYOMI_TEST_APP_DIR || path.join(testRoot, 'app');
const app = pathToFileURL(path.resolve(appDir, 'index.html')).href;
const youtube = '9Ur5IzDKqV.TizenYouTube';
const netflix = 'org.tizen.netflix-app';

async function fixture(browser, pins, options = {}) {
    const page = await browser.newPage({
        viewport: options.viewport || { width: 1920, height: 1080 },
        timezoneId: options.changeTimezone ? undefined : 'Asia/Kathmandu'
    });
    page.on('pageerror', error => { throw error; });
    await page.addInitScript(({ pins, netflix, options }) => {
        const preferences = { intro: Boolean(options.intro), handoff: false, ...options.preferences };
        if (options.deterministic) Math.random = () => 0;
        window.weatherRequests = [];
        if (options.illusionAssets) {
            const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
            const delayed = [];
            window.illusionRequests = 0;
            window.releaseIllusion = () => delayed.splice(0).forEach(release => release());
            Object.defineProperty(HTMLImageElement.prototype, 'src', {
                ...src,
                set(value) {
                    if (!value.endsWith('/illusion-veil.png')) {
                        src.set.call(this, value);
                        return;
                    }
                    window.illusionRequests++;
                    if (options.illusionAssets === 'late') {
                        delayed.push(() => src.set.call(this, value));
                    } else {
                        const file = { missing: 'missing-veil.png', size: 'dust.png' }[options.illusionAssets];
                        src.set.call(this, file ? value.replace('illusion-veil.png', file) : value);
                    }
                }
            });
        }

        if (options.mockWeather) {
            class MockWeatherRequest {
                open(method, url) { this.method = method; this.url = url; }
                send() { weatherRequests.push(this); }
                abort() { this.aborted = true; }
            }
            window.XMLHttpRequest = MockWeatherRequest;
        }
        if (options.brokenAtlas) {
            const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
            Object.defineProperty(HTMLImageElement.prototype, 'src', {
                ...src,
                set(value) {
                    if (value.endsWith('/hair-packed.png')) {
                        value = value.replace('hair-packed.png',
                            options.brokenAtlas === 'size' ? 'hair.png' : 'missing.png');
                    }
                    src.set.call(this, value);
                }
            });
        }
        if (options.brokenEye) {
            preferences.wallpaper = 'normal';
            const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
            Object.defineProperty(HTMLImageElement.prototype, 'src', {
                ...src,
                set(value) {
                    src.set.call(this, value.endsWith('/eclipse/eye-1.png') ? 'missing-eye.png' : value);
                }
            });
        }
        if (!options.fresh && !localStorage.getItem('tsukuyomi.preferences.v1')) {
            localStorage.setItem('tsukuyomi.preferences.v1', JSON.stringify(preferences));
            if (options.eternal) {
                localStorage.setItem('tsukuyomi.eternal.preferences.v1', JSON.stringify(options.eternal));
            }
        }
        if (options.sceneFailures) {
            const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
            const delayed = [];
            window.releaseScenes = () => delayed.splice(0).forEach(release => release());
            Object.defineProperty(HTMLImageElement.prototype, 'src', {
                ...src,
                set(value) {
                    if (value.endsWith('/violet_sovereign/wallpaper.jpg')) {
                        delayed.push(() => src.set.call(this, value));
                    } else {
                        src.set.call(this, value.endsWith('/crimson_moon/wallpaper.jpg') ? 'missing-scene.jpg' : value);
                    }
                }
            });
        }
        const catalog = [
            { id: netflix, name: 'Netflix' },
            { id: 'org.samsung.RGBTest', name: 'RGB Test' },
            { id: 'platform.test01', name: 'Samsung TV RGB/Panel Test Pattern' },
            { id: 'org.tizen.netflixlowmem', name: 'Netflix Helper' },
            { id: 'hidden', name: 'Hidden App', show: false },
            { id: 'music.spotify', name: 'Spotify' },
            ...(options.spotify ? [
                { id: 'rJeHak5zRg.Spotify', packageId: 'rJeHak5zRg', name: 'Spotify (TV)', iconPath: options.spotify },
                { id: 'rJeHak5zRg.SpotifyService', packageId: 'rJeHak5zRg', name: 'Spotify Service' }
            ] : []),
            ...Array.from({ length: 12 }, (_, i) => ({ id: 'app.' + i, name: 'Library ' + i }))
        ];
        if (!localStorage.getItem('tsukuyomi.home-apps.v1')) {
            localStorage.setItem('tsukuyomi.home-apps.v1', JSON.stringify({
                pins, baseline: Date.now(),
                known: catalog.map(entry => entry.id),
                removed: [],
                cached: catalog.filter(entry => pins.includes(entry.id)).map(entry => ({ ...entry, key: entry.id }))
            }));
        }
        window.catalog = catalog;
        window.calls = [];
        window.sourceRequests = [];
        window.tizen = {
            ApplicationControl: function (operation) { this.operation = operation; },
            application: {
                getAppsInfo: done => {
                    if (options.holdDiscovery) window.finishDiscovery = () => done(catalog);
                    else done(catalog);
                },
                getAppInfo: id => catalog.find(entry => entry.id === id),
                getAppsContext: done => done([]),
                launch: (id, done) => { calls.push(['direct', id]); done(); },
                launchAppControl: (control, id, done, reject) => {
                    calls.push([control.operation, id]);
                    if (window.rejectControl) {
                        reject({ name: window.rejectControl });
                    } else {
                        done();
                    }
                }
            },
            systeminfo: { getPropertyValue: (key, done) => sourceRequests.push(done) }
        };
    }, { pins, netflix, options });
    if (!options.realTime) {
        await page.clock.install(options.time ? { time: new Date(options.time) } : undefined);
        if (options.paused) await page.clock.pauseAt(new Date(options.time).getTime() + 1000);
    }
    await page.goto(options.app || app);
    if (!options.realTime) await page.clock.runFor(50);
    return page;
}

function key(page, code, release = true, repeat = false) {
    return page.evaluate(({ code, release, repeat }) => {
        const event = new KeyboardEvent('keydown', { keyCode: code, bubbles: true, cancelable: true, repeat });
        document.dispatchEvent(event);
        if (release) {
            document.dispatchEvent(new KeyboardEvent('keyup', { keyCode: code, bubbles: true }));
        }
        return event.defaultPrevented;
    }, { code, release, repeat });
}

async function current(page, view, focus) {
    assert.equal(await page.locator('.screen:visible').getAttribute('id'), view);
    assert.equal(await page.locator(':focus').getAttribute('data-action'), focus);
}

async function run() {
    testCaptionLibrary();
    testShinobiRegistrations();
    testRotationPolicy();
    const browserArgs = ['--allow-file-access-from-files'];
    // Keep pixel comparisons on Chromium's software rendering path.
    if (process.argv.includes('--kagami-illusion')) browserArgs.push('--disable-gpu');
    const browser = await chromium.launch({
        executablePath: process.env.CHROME || undefined,
        args: browserArgs
    });
    try {
        if (process.argv.includes('--kagami-illusion')) {
            await testKagamiIllusion(browser);
            return;
        }
        if (process.argv.includes('--kagami-illusion-timing')) {
            await testIllusionTiming(browser);
            return;
        }
        if (process.argv.includes('--kagami-timing')) {
            await testKagamiTiming(browser);
            return;
        }
        if (process.argv.includes('--kagami-atlas')) {
            await testKagamiAtlas(browser);
            return;
        }
        if (process.argv.includes('--kagami-pilot')) {
            await testKagamiPilot(browser);
            return;
        }
        if (process.argv.includes('--scene-layouts')) {
            await testSceneLayouts(browser);
            console.log('All 24 scene layouts passed at 1080p and 720p.');
            return;
        }
        if (process.argv.includes('--captions')) {
            await testCaptionLifecycle(browser);
            await testIdleCaptionTiming(browser);
            await testCaptionStyles(browser);
            await testEternalThemes(browser);
            console.log('Caption, theme, and presentation checks passed.');
            return;
        }
        if (process.argv.includes('--home-usability')) {
            await testDockMove(browser);
            await testSpotify(browser);
            console.log('Home dock move, contextual guidance and Spotify checks passed.');
            return;
        }
        await testUIRefinement(browser);
        if (process.argv.includes('--ui-refinement')) {
            console.log('Home, Idle, contextual hints and menu focus checks passed.');
            return;
        }
        await testDockMove(browser);
        const page = await fixture(browser, ['@apps', '@youtube', '@sources', '@netflix']);
        const click = selector => page.locator(selector).click();
        const calls = () => page.evaluate(() => window.calls);
        assert.deepEqual(await page.locator('#dock .app-name').allTextContents(), ['YouTube', 'Netflix']);
        await current(page, 'home', 'youtube');
        await key(page, 39);
        await key(page, 38);
        await key(page, 40);
        await current(page, 'home', 'netflix');

        for (let i = 0; i < 4; i++) {
            await click('#home [data-action=settings]');
            await current(page, 'settings', 'themeMode');
            await key(page, 10009);
            await current(page, 'home', 'settings');
        }

        await click('#home [data-action=apps]');
        assert.equal(await page.locator('#app-list').getByText('RGB Test').count(), 0);
        assert.equal(await page.locator('#app-list').getByText('Hidden App').count(), 0);
        const spotify = page.locator('#app-list button').filter({ hasText: 'Spotify' });
        await spotify.focus();
        assert.equal(await page.locator('#apps [data-action=app-options]').count(), 0);
        await key(page, 13, false);
        await current(page, 'app-actions', 'open-app');
        await key(page, 13, false);
        await key(page, 13, true, true);
        assert.deepEqual(await calls(), []);
        await key(page, 10009, false);
        await key(page, 10009, true);
        await current(page, 'apps', 'app-menu');
        assert.equal(await page.locator(':focus .app-name').textContent(), 'Spotify');
        assert.equal(await spotify.locator('.app-icon b').textContent(), 'S');
        assert.equal(await spotify.locator('.app-icon img').count(), 0);
        await key(page, 10009);
        await current(page, 'home', 'apps');

        await click('#home [data-action=settings]');
        await click('#settings [data-action=about]');
        await current(page, 'about', 'back');
        await key(page, 10009);
        await current(page, 'settings', 'about');
        await key(page, 10009);
        await current(page, 'home', 'settings');

        await click('#home [data-action=sources]');
        await key(page, 10009);
        await click('#home [data-action=sources]');
        await page.evaluate(() => {
            sourceRequests[1]({ connected: [{ type: 'HDMI', number: 2 }] });
            sourceRequests[0]({ connected: [{ type: 'HDMI', number: 1 }] });
        });
        assert.deepEqual(await page.locator('#source-list button').allTextContents(), ['HDMI 2']);
        await key(page, 10009);

        const operation = 'http://tizen.org/appcontrol/operation/default';
        await key(page, 40);
        await current(page, 'home', 'netflix');
        await key(page, 13, false);
        await page.clock.runFor(3000);
        await key(page, 13, true);
        assert.deepEqual(await calls(), [[operation, netflix]]);
        await key(page, 37);
        await page.evaluate(() => { window.rejectControl = 'NotFoundError'; });
        await key(page, 13);
        assert.deepEqual(await calls(), [[operation, netflix], [operation, youtube], ['direct', youtube]]);
        await page.clock.runFor(3000);
        await page.evaluate(() => { window.rejectControl = 'UnknownError'; });
        await key(page, 13);
        await key(page, 13);
        assert.deepEqual((await calls()).slice(-2), [[operation, youtube], ['direct', youtube]]);
        await page.clock.runFor(3000);
        await page.evaluate(() => {
            const report = () => {};
            TsukuyomiTV.launch({ id: 'org.samsung.RGBTest', name: 'RGB Test' }, report);
            TsukuyomiTV.launch({ id: 'platform.test01', name: 'Safe-looking name' }, report);
            TsukuyomiTV.launch({ id: 'different.test', name: 'Samsung TV RGB/Panel Test Pattern' }, report);
            TsukuyomiTV.launch({ id: 'hidden', name: 'Safe-looking name' }, report);
            TsukuyomiTV.launch(null, report);
        });
        assert.equal((await calls()).length, 5);

        for (let i = 0; i < 3; i++) {
            await page.clock.runFor(30000);
            assert.equal(await page.locator('.cinematic-idle').count(), 1);
            assert.equal(await key(page, 447), false);
            assert.equal(await key(page, 65385), false);
            assert.equal(await page.locator('.cinematic-idle').count(), 1);
            await key(page, 13, false);
            await key(page, 13, true);
            await current(page, 'home', 'youtube');
            assert.equal(await page.locator('.cinematic-idle').count(), 0);
            assert.equal((await calls()).length, 5);
        }
        await page.close();

        const empty = await fixture(browser, []);
        await current(empty, 'home', 'apps');
        assert.equal(await empty.locator('#home-empty').isVisible(), true);
        await key(empty, 40);
        await key(empty, 13);
        await empty.locator('#app-list button').filter({ hasText: 'Spotify' }).click();
        await empty.locator('[data-action=toggle-pin]:visible').click();
        await key(empty, 10009);
        await key(empty, 10009);
        await key(empty, 40);
        await current(empty, 'home', 'app');
        assert.deepEqual(await empty.locator('#dock .app-name').allTextContents(), ['Spotify']);
        await empty.locator('#home [data-action=apps]').click();
        await empty.locator('#app-list').getByText('Spotify', { exact: true }).click();
        await empty.locator('[data-action=toggle-pin]:visible').click();
        await key(empty, 10009);
        await empty.evaluate(() => catalog.push({ id: 'app.new', name: 'New App' }));
        await empty.locator('#apps [data-action=refresh]').click();
        await key(empty, 10009);
        assert.deepEqual(await empty.locator('#dock .app-name').allTextContents(), ['New App']);
        await empty.reload();
        assert.deepEqual(await empty.locator('#dock .app-name').allTextContents(), ['New App']);
        await empty.close();

        const many = await fixture(browser, Array.from({ length: 12 }, (_, i) => 'app.' + i));
        for (let i = 0; i < 11; i++) { await key(many, 39); }
        assert.equal(await many.locator('#dock-position').textContent(), '12 / 12');
        assert.ok(await many.locator('#dock').evaluate(el => el.scrollLeft > 0));
        await key(many, 38);
        await key(many, 40);
        assert.equal(await many.locator(':focus .app-name').textContent(), 'Library 11');
        await many.locator('#home [data-action=apps]').click();
        assert.equal(await many.locator('#idle-quote').evaluate(el => getComputedStyle(el).opacity), '0');
        const list = many.locator('#app-list');
        assert.equal(await list.getByText('Samsung TV RGB/Panel Test Pattern').count(), 0);
        const first = await list.locator('button').nth(0).boundingBox();
        const second = await list.locator('button').nth(1).boundingBox();
        assert.equal(first.y, second.y);
        assert.ok(second.x > first.x);
        if (process.env.QA_DIR) {
            fs.mkdirSync(process.env.QA_DIR, { recursive: true });
            await many.screenshot({ path: path.join(process.env.QA_DIR, 'installed-apps-1080.png') });
        }
        await list.locator('button').last().focus();
        assert.ok(await list.evaluate(el => el.scrollTop > 0));
        await key(many, 37);
        if (await many.locator(':focus').getAttribute('data-action') !== 'refresh') {
            await key(many, 37);
        }
        await current(many, 'apps', 'refresh');
        await key(many, 13);
        assert.equal(await many.locator('#app-help').textContent(), 'Installed apps updated.');
        await key(many, 40);
        await current(many, 'apps', 'app-menu');
        await list.getByText('Library 11', { exact: true }).click();
        await many.locator('#app-actions [data-action=pin-left]').click();
        await key(many, 10009);
        await key(many, 10009);
        assert.deepEqual((await many.locator('#dock .app-name').allTextContents()).slice(-2), ['Library 11', 'Library 10']);
        await many.reload();
        assert.deepEqual((await many.locator('#dock .app-name').allTextContents()).slice(-2), ['Library 11', 'Library 10']);
        await many.close();

        await testEternalRotation(browser);
        await testEternalThemes(browser);
        await testEternalFailures(browser);
        await testThemes(browser);
        await testHorizon(browser);
        await testCaptionLifecycle(browser);
        await testIdleCaptionTiming(browser);
        await testCaptionStyles(browser);
        await testWeather(browser);
        await testSpotify(browser);
        const fallback = await fixture(browser, ['@youtube'], { brokenEye: true });
        await fallback.waitForFunction(() => document.getElementById('stage').dataset.theme === 'eclipse');
        assert.match(await fallback.locator('#wallpaper').getAttribute('src'), /cinematic\/eclipse\/wallpaper\.jpg$/);
        assert.equal(await fallback.locator('.portrait-shift').count(), 0);
        assert.equal(await fallback.locator('#scene-hair').isVisible(), true);
        await fallback.close();
        const startup = await fixture(browser, ['@youtube'], {
            intro: true, time: localTime('20:00:00').toISOString(),
            preferences: { themeMode: 'auto', wallpaper: 'classic' }
        });
        assert.equal(await startup.locator('#transition').isVisible(), true);
        await startup.waitForFunction(() => document.getElementById('stage').dataset.theme === 'eclipse');
        assert.equal(await startup.locator('#transition').isVisible(), true);
        await startup.clock.runFor(1500);
        assert.equal(await startup.locator('#transition').isVisible(), false);
        await current(startup, 'home', 'youtube');
        await startup.close();
        console.log('Launcher navigation, theme, lifecycle and Tizen mock regressions passed.');
    } finally {
        await browser.close();
    }
}

async function testUIRefinement(browser) {
    const qa = process.env.QA_DIR;
    if (qa) fs.mkdirSync(qa, { recursive: true });
    const themes = [
        ['eclipse', 'normal', null],
        ['deep_night', 'night', null],
        ['nine_tailed_dawn', 'night', 'nine_tailed_dawn'],
        ['legacy_of_the_sannin', 'night', 'legacy_of_the_sannin']
    ];
    for (const [id, wallpaper, eternal] of themes) {
        const page = await fixture(browser, ['@youtube', '@netflix'], {
            time: localTime('20:15:00').toISOString(),
            preferences: { wallpaper },
            eternal: eternal ? { base: wallpaper, baseMode: 'manual', wallpaper: eternal, mode: 'manual' } : null
        });
        const masthead = page.locator('.masthead');
        const quote = page.locator('#idle-quote');
        const optionsHint = page.locator('#pin-options');
        const adjustHint = page.locator('#setting-guide');
        const settings = page.locator('#home [data-action=settings]');
        const opacity = locator => locator.evaluate(el => Number(getComputedStyle(el).opacity));
        const capture = async name => {
            if (qa) {
                await page.evaluate(async () => {
                    await document.fonts.ready;
                    for (const selector of ['.interface', '.shade', '#idle-quote']) {
                        document.querySelector(selector).getAnimations().forEach(animation => animation.finish());
                    }
                });
                await page.screenshot({ path: path.join(qa, name + '.png') });
            }
        };
        await page.locator('#stage[data-theme=' + id + ']').waitFor();
        assert.equal(await masthead.textContent().then(text => text.trim()), 'TSUKUYOMI');
        assert.equal(await masthead.locator('img').count(), 0);
        assert.equal(await opacity(masthead), .87);
        assert.equal(await optionsHint.isVisible(), true);
        assert.equal(await page.locator('.hint-rail').count(), 0);
        assert.equal(await page.locator('#status').isVisible(), false);
        const card = page.locator('#dock .tile').first();
        const tools = page.locator('.home-utilities button').first();
        assert.equal((await card.boundingBox()).x, (await tools.boundingBox()).x);
        assert.ok((await optionsHint.boundingBox()).x < 550);
        assert.equal((await quote.boundingBox()).x, (await page.locator('#home-readout').boundingBox()).x);
        assert.ok((await quote.boundingBox()).x + (await quote.boundingBox()).width < 1030);
        await capture(id + '-home-1080');
        if (id !== 'deep_night') {
            await page.setViewportSize({ width: 1280, height: 720 });
            await page.clock.runFor(30000);
            await page.locator('#stage.cinematic-idle').waitFor();
            await page.waitForFunction(() =>
                Number(getComputedStyle(document.querySelector('.interface')).opacity) === 0 &&
                Number(getComputedStyle(document.getElementById('idle-quote')).opacity) === 1);
            assert.equal(await opacity(page.locator('.interface')), 0);
            assert.equal(await opacity(page.locator('#home-readout')), .8);
            assert.ok((await quote.boundingBox()).y > 470);
            assert.equal(await opacity(quote), 1);
            await capture(id + '-idle-720');
            await key(page, 13);
            await current(page, 'home', 'youtube');
            assert.equal(await page.locator('#stage.cinematic-idle').count(), 0);
            assert.deepEqual(await page.evaluate(() => calls), []);
        }
        if (id === 'eclipse') {
            await page.setViewportSize({ width: 1920, height: 1080 });
            await key(page, 38);
            assert.equal(await optionsHint.isVisible(), false);
            await key(page, 40);
            await current(page, 'home', 'youtube');
            await settings.click();
            assert.equal(await adjustHint.isVisible(), true);
            assert.equal(await opacity(masthead), .68);
            assert.equal(await page.locator('#scene-hair').isVisible(), true);
            await capture('settings-1080');
            const picker = page.locator('#settings [data-action=wallpaper]');
            await picker.focus();
            assert.equal(await adjustHint.isVisible(), false);
            await key(page, 13);
            await current(page, 'themes', 'choose-theme');
            assert.equal(await adjustHint.isVisible(), false);
            await capture('scene-picker-1080');
            await key(page, 10009);
            await current(page, 'settings', 'wallpaper');
            await page.locator('#settings [data-action=reduced]').click();
            assert.equal(await page.locator('#scene-hair').isVisible(), false);
            await page.locator('#settings [data-action=reduced]').click();
            await page.locator('#settings [data-action=motion]').click();
            await page.locator('#settings [data-action=motion]').click();
            assert.equal(await page.locator('#scene-hair').isVisible(), false);
            await key(page, 10009);
            await current(page, 'home', 'settings');
            await page.locator('#home [data-action=apps]').click();
            assert.equal(await optionsHint.isVisible(), false);
            await key(page, 38);
            await current(page, 'apps', 'refresh');
            assert.equal(await adjustHint.isVisible(), false);
            await key(page, 40);
            assert.equal(await optionsHint.isVisible(), false);
            await capture('installed-apps-1080');
            await key(page, 10009);
            await current(page, 'home', 'apps');
        }
        await page.close();
    }
}

async function testDockMove(browser) {
    const spotify = 'rJeHak5zRg.Spotify';
    const pins = [spotify, '@youtube', '@netflix', ...Array.from({ length: 5 }, (_, i) => 'app.' + i)];
    const page = await fixture(browser, pins, {
        time: localTime('20:15:00').toISOString(), holdDiscovery: true,
        spotify: '/native-white-spotify.png', preferences: { wallpaper: 'normal' }
    });
    const qa = process.env.QA_DIR;
    const dock = page.locator('#dock');
    const guide = page.locator('#move-guide');
    const options = page.locator('#pin-options');
    const keys = () => dock.locator('button').evaluateAll(nodes => nodes.map(node => node.itemKey));
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tsukuyomi.home-apps.v1')).pins);
    const focused = () => page.locator(':focus').evaluate(el => el.itemKey);
    const begin = async () => {
        await key(page, 40);
        await current(page, 'app-actions', 'move-on-home');
        await key(page, 13);
        await guide.waitFor();
        assert.equal(await options.isVisible(), false);
        assert.equal(await focused(), spotify);
    };
    await page.locator('#stage[data-theme=eclipse]').waitFor();
    await current(page, 'home', 'app');
    await page.locator('#dock .spotify-icon img:visible').waitFor();
    if (qa) {
        fs.mkdirSync(qa, { recursive: true });
        await page.screenshot({ path: path.join(qa, 'home-1080.png') });
    }
    await begin();
    await key(page, 37); // First position.
    assert.deepEqual(await keys(), pins);
    await key(page, 39);
    assert.deepEqual((await keys()).slice(0, 2), ['@youtube', spotify]);
    assert.deepEqual(await saved(), pins);
    await key(page, 10009);
    assert.deepEqual(await keys(), pins);
    assert.equal(await guide.isVisible(), false);
    assert.equal(await options.isVisible(), true);
    assert.equal(await focused(), spotify);
    await begin();
    await page.evaluate(() => {
        catalog.find(app => app.id === 'app.4').name = 'Updated Library';
        window.finishDiscovery();
    });
    assert.equal(await dock.getByText('Updated Library').count(), 0);
    await page.clock.runFor(31000);
    assert.equal(await page.locator('#stage.cinematic-idle').count(), 0);
    for (let i = 0; i < pins.length; i++) await key(page, 39);
    assert.equal((await keys()).at(-1), spotify);
    assert.ok(await dock.evaluate(el => el.scrollLeft > 0));
    assert.equal(await focused(), spotify);
    assert.deepEqual(await saved(), pins);
    await key(page, 37);
    assert.equal((await keys()).at(-2), spotify);
    assert.equal(await focused(), spotify);
    if (qa) await page.screenshot({ path: path.join(qa, 'move-overflow-1080.png') });
    const changed = await keys();
    await key(page, 13, false);
    await key(page, 13, true, true);
    assert.deepEqual(await page.evaluate(() => calls), []);
    assert.deepEqual(await saved(), changed);
    assert.equal(await dock.getByText('Updated Library').count(), 1);
    assert.equal(await guide.isVisible(), false);
    assert.equal(await focused(), spotify);

    await page.reload();
    assert.deepEqual(await keys(), changed);
    await page.evaluate(() => window.finishDiscovery());
    assert.deepEqual(await keys(), changed);
    const spotifyTile = dock.getByRole('button', { name: 'Spotify (TV)' });
    await spotifyTile.focus();
    await key(page, 13);
    assert.deepEqual(await page.evaluate(() => calls), [['direct', spotify]]);
    await page.clock.runFor(34000);
    await page.locator('#stage.cinematic-idle').waitFor();
    await key(page, 40); // Wake alone does not open Options.
    await current(page, 'home', 'app');
    assert.equal(await guide.isVisible(), false);
    await begin();
    await key(page, 37);
    await visibility(page, true);
    await visibility(page, false);
    assert.equal(await guide.isVisible(), false);
    assert.deepEqual(await keys(), changed);
    await page.close();

    for (const preferences of [{ motion: 'static' }, { reduced: true }]) {
        const still = await fixture(browser, ['@youtube', '@netflix'], { preferences });
        await key(still, 40);
        await key(still, 13);
        await key(still, 39);
        assert.equal(await still.locator('#move-guide').isVisible(), true);
        assert.equal(await still.locator('.slide-from-left, .slide-from-right').count(), 0);
        await key(still, 10009);
        assert.deepEqual(await still.locator('#dock .app-name').allTextContents(), ['YouTube', 'Netflix']);
        await still.close();
    }
}

async function testThemes(browser) {
    const page = await fixture(browser, ['@youtube', '@netflix']);
    const stage = page.locator('#stage');
    const assets = page.locator('#wallpaper');
    const quote = page.locator('#idle-quote');
    const driftCount = () => page.locator('.drift:visible').count();
    const setting = action => page.locator('#settings [data-action=' + action + ']');
    const names = ['deep_night', 'eclipse', 'konoha_woods', 'amber_dusk'];
    const qa = process.env.QA_DIR;

    async function waitTheme(name) {
        await page.clock.runFor(120);
        await stage.evaluate((element, name) => new Promise((resolve, reject) => {
            if (element.getAttribute('data-theme') === name) {
                resolve();
                return;
            }
            const observer = new MutationObserver(() => {
                if (element.getAttribute('data-theme') === name) {
                    observer.disconnect();
                    clearTimeout(timer);
                    resolve();
                }
            });
            observer.observe(element, { attributes: true });
            const timer = setTimeout(() => {
                observer.disconnect();
                reject(new Error('Theme did not load: ' + name));
            }, 4000);
        }), name);
    }

    async function capture(name) {
        if (qa) {
            fs.mkdirSync(qa, { recursive: true });
            await page.screenshot({ path: path.join(qa, name + '.png') });
        }
    }

    const leafCounts = { deep_night: 0, eclipse: 0, konoha_woods: 2, amber_dusk: 3 };
    const eyeCounts = { deep_night: 1, eclipse: 2, konoha_woods: 1, amber_dusk: 2 };
    const accentColors = {
        deep_night: 'rgb(201, 186, 242)', eclipse: 'rgb(239, 168, 174)',
        konoha_woods: 'rgb(164, 215, 196)', amber_dusk: 'rgb(237, 186, 148)',
        classic: 'rgb(242, 162, 174)'
    };
    const hair = page.locator('#scene-hair');
    const cloak = page.locator('#scene-cloak');
    const mist = page.locator('#scene-mist');
    const aura = page.locator('#scene-aura');
    const iris = page.locator('.portrait-shift');
    const position = locator => locator.evaluate(el => el.style.backgroundPosition);

    async function checkPalette(theme) {
        const color = locator => locator.evaluate(el => getComputedStyle(el).color);
        const boxStyles = locator => locator.evaluate(el => {
            const style = getComputedStyle(el);
            return [style.borderColor, style.backgroundColor];
        });
        const accent = accentColors[theme];
        assert.equal(await color(page.locator('#clock-period')), accent);
        await page.locator('#home [data-action=settings]').click();
        assert.equal(await color(page.locator('[data-value=themeMode]')), accent);
        await page.waitForTimeout(170);
        const focused = await boxStyles(page.locator(':focus'));
        assert.notDeepEqual(focused, await boxStyles(setting('wallpaper')));
        if (qa) await capture(theme + '-settings-1080');
        await key(page, 10009);
        for (const screen of ['apps', 'sources']) {
            await page.locator('#home [data-action=' + screen + ']').click();
            assert.equal(await color(page.locator('#' + screen + ' [data-action=back] span')), accent);
            await flashFocus();
            if (qa && theme === 'konoha_woods') await capture(theme + '-' + screen + '-1080');
            if (screen === 'apps') {
                await page.locator('#app-list .library-row').first().click();
                assert.equal(await color(page.locator('#app-actions [data-action=back] span')), accent);
                await flashFocus();
                if (qa && theme === 'konoha_woods') await capture(theme + '-actions-1080');
                await key(page, 10009);
            }
            await key(page, 10009);
        }
        if (theme === 'konoha_woods') {
            await page.locator('#home [data-action=settings]').click();
            await setting('confirm').click();
            await flashFocus();
            if (qa) await capture(theme + '-confirm-1080');
            await key(page, 10009);
            await key(page, 10009);
        }
        await key(page, 40);

        async function flashFocus() {
            await page.waitForFunction(({ focused }) =>
                getComputedStyle(document.activeElement).borderColor === focused[0] &&
                getComputedStyle(document.activeElement).backgroundColor === focused[1], { focused });
        }
    }

    async function cycle() {
        await page.locator('#home [data-action=settings]').click();
        await setting('wallpaper').click();
        await page.evaluate(() => {
            const rows = document.querySelectorAll('#theme-list button');
            const index = Array.from(rows).findIndex(row => row.getAttribute('aria-pressed') === 'true');
            rows[(index + 1) % 5].click();
        });
        await key(page, 10009);
        await key(page, 40);
    }

    async function checkAtlas(role, theme) {
        const texture = await page.evaluate(async ({ theme, role }) => {
            const spec = TsukuyomiSceneArt[theme][role];
            const image = new Image();
            image.src = 'assets/cinematic/' + theme + '/' + role + '.png';
            await image.decode();
            return { spec, width: image.naturalWidth, height: image.naturalHeight };
        }, { theme, role });
        const [x, y, width, height, columns, frames] = texture.spec;
        const rows = frames / columns;
        assert.equal(rows % 1, 0);
        assert.ok(x + width <= 1920 && y + height <= 1080);
        assert.ok(Math.max(texture.width, texture.height) <= 2048);
        const density = role === 'cloak' ? .46 : .68;
        assert.equal(texture.width, columns * Math.floor(width * density));
        assert.equal(texture.height, rows * Math.floor(height * density));
    }

    for (const theme of names) {
        await waitTheme(theme);
        assert.match(await assets.getAttribute('src'), new RegExp('/cinematic/' + theme + '/wallpaper.jpg$'));
        assert.match(await aura.evaluate(el => el.style.backgroundImage), new RegExp('/' + theme + '/aura.png'));
        assert.equal(await iris.count(), eyeCounts[theme]);
        assert.equal(await page.locator('.portrait-lids').count(), eyeCounts[theme]);
        assert.equal(await iris.first().evaluate(el => getComputedStyle(el).transitionDuration), '0.3s');
        assert.deepEqual(await stage.evaluate(theme => [...document.querySelectorAll('.portrait-eye')].map(el =>
            [parseInt(el.style.left), parseInt(el.style.top), parseInt(el.style.width), parseInt(el.style.height)])),
            await page.evaluate(theme => TsukuyomiSceneArt[theme].eyes.map(eye => eye.slice(0, 4)), theme));
        assert.equal(await driftCount(), leafCounts[theme]);
        assert.equal(await cloak.isVisible(), false);
        assert.match(await mist.evaluate(el => el.style.backgroundImage), new RegExp('/' + theme + '/mist.png'));
        assert.equal(await mist.isVisible(), true);
        await page.waitForFunction(() => getComputedStyle(document.getElementById('idle-quote')).opacity === '0.91');
        await checkAtlas('hair', theme);
        const a = await position(hair);
        await page.clock.runFor(240);
        assert.notEqual(await position(hair), a);
        const gaze = () => iris.first().evaluate(el => el.style.transform);
        await key(page, 39);
        const right = await gaze();
        await key(page, 37);
        const left = await gaze();
        assert.notEqual(left, right);
        await key(page, 39);
        assert.equal(await gaze(), right);
        await key(page, 38);
        assert.notEqual(await gaze(), right);
        await key(page, 40);
        assert.equal(await gaze(), right);
        if (qa) {
            for (let step = 0; step < 6; step++) {
                await capture(theme + '-light-1080-' + step);
                await page.clock.runFor(400);
            }
        }
        await checkPalette(theme);
        await cycle();
    }

    await waitTheme('classic');
    assert.equal(await iris.count(), 2);
    assert.equal(await hair.isVisible(), false);
    const classicEye = await page.locator('.portrait-eye').first().boundingBox();
    assert.deepEqual([classicEye.x, classicEye.y], [1368, 338]);
    await capture('classic-light-1080');
    await checkPalette('classic');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForFunction(() => window.innerWidth === 1280, { polling: 50 });
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    assert.equal(await stage.evaluate(el => Math.round(el.getBoundingClientRect().width)), 1280);
    await capture('classic-light-720');

    await page.locator('#home [data-action=settings]').click();
    await setting('motion').click();
    // Classic -> Deep Night -> Eclipse -> Konoha in the same event turn.
    await page.evaluate(() => {
        const opener = document.querySelector('#settings [data-action=wallpaper]');
        const rows = document.querySelectorAll('#theme-list button');
        [0, 1, 2].forEach(index => { opener.click(); rows[index].click(); });
    });
    await waitTheme('konoha_woods');
    await key(page, 10009);
    assert.equal(await driftCount(), 3);
    assert.equal(await page.locator('#scene-mist-far').isVisible(), true);
    assert.equal(await cloak.isVisible(), false);
    await capture('forest-full-720-start');
    const smokePose = await mist.evaluate(el => getComputedStyle(el).transform);
    const auraOpacity = await aura.evaluate(el => Number(getComputedStyle(el).opacity));
    assert.ok(auraOpacity > 0.45);
    await page.evaluate(() => document.getAnimations().forEach(animation => {
        animation.currentTime += 3700;
    }));
    assert.notEqual(await mist.evaluate(el => getComputedStyle(el).transform), smokePose);
    await capture('forest-full-720-mid');

    // Hide and restore the page repeatedly. Synthetic lifecycle signals use
    // the same event handlers as Tizen and keep the browser clock controllable.
    const visibility = hidden => page.evaluate(hidden => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
        document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    for (let i = 0; i < 3; i++) {
        await visibility(true);
        const stopped = await position(hair);
        await page.clock.runFor(35000);
        assert.equal(await position(hair), stopped);
        assert.equal(await hair.isVisible(), false);
        assert.equal(await driftCount(), 0);
        assert.equal(await page.locator('.cinematic-idle').count(), 0);
        await visibility(false);
        assert.equal(await driftCount(), 3);
        await page.clock.runFor(30000);
        assert.equal(await page.locator('.cinematic-idle').count(), 1);
        await page.waitForFunction(() => getComputedStyle(document.getElementById('idle-quote')).opacity === '1');
        if (i === 0) {
            await capture('forest-idle-720');
        }
        const focused = await page.locator(':focus').getAttribute('data-action');
        await key(page, 37);
        await current(page, 'home', focused);
        assert.equal(await page.locator('.cinematic-idle').count(), 0);
    }

    await page.locator('#home [data-action=settings]').click();
    await setting('motion').click();
    await setting('idleQuote').click();
    await key(page, 10009);
    assert.equal(await driftCount(), 0);
    assert.equal(await page.locator('#scene-aura').isVisible(), true);
    await page.clock.runFor(30000);
    assert.equal(await page.locator('.cinematic-idle').count(), 1);
    await page.waitForFunction(() => getComputedStyle(document.getElementById('idle-quote')).opacity === '0');
    await key(page, 13);
    await capture('forest-static-720');

    await page.locator('#home [data-action=settings]').click();
    await setting('motion').click();
    await setting('reduced').click();
    await key(page, 10009);
    assert.equal(await driftCount(), 0);
    assert.equal(await stage.evaluate(el => el.classList.contains('reduced')), true);
    await page.reload();
    await waitTheme('konoha_woods');
    assert.equal(await stage.evaluate(el => el.classList.contains('quote-enabled')), false);
    assert.equal(await stage.evaluate(el => el.classList.contains('reduced')), true);
    await page.locator('#home [data-action=settings]').click();
    await setting('reduced').click();
    await setting('idleQuote').click();
    await key(page, 10009);
    for (const theme of ['konoha_woods', 'amber_dusk', 'deep_night', 'eclipse']) {
        await waitTheme(theme);
        assert.equal(await driftCount(), leafCounts[theme]);
        assert.equal(await iris.count(), eyeCounts[theme]);
        const box = await page.locator('.portrait-eye').first().boundingBox();
        const coordinates = await page.evaluate(theme => TsukuyomiSceneArt[theme].eyes[0].slice(0, 2), theme);
        assert.ok(Math.abs(box.x - coordinates[0] * 2 / 3) < .1);
        assert.ok(Math.abs(box.y - coordinates[1] * 2 / 3) < .1);
        if (qa) await page.waitForFunction(() => getComputedStyle(document.getElementById('idle-quote')).opacity === '0.91');
        await capture(theme + '-light-720');
        if (theme !== 'eclipse') {
            await cycle();
            if (theme === 'amber_dusk') {
                await waitTheme('classic');
                await cycle();
            }
        }
    }
    await page.locator('#home [data-action=settings]').click();
    await setting('motion').click();
    await key(page, 10009);
    assert.equal(await cloak.isVisible(), true);
    await checkAtlas('cloak', 'eclipse');
    const frame = await position(cloak);
    await page.clock.runFor(230);
    assert.notEqual(await position(cloak), frame);
    if (qa) {
        for (let step = 0; step < 9; step++) {
            await capture('eclipse-full-720-' + step);
            await page.clock.runFor(410);
        }
    }

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.getElementById('stage').classList.contains('reduced'));
    assert.equal(await driftCount(), 0);
    assert.equal(await iris.first().isVisible(), false);
    await page.close();
}

const localTime = time => new Date('2026-11-24T' + time + '+05:45');

async function visibility(page, hidden) {
    await page.evaluate(hidden => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
        document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
}

async function testHorizon(browser) {
    const page = await fixture(browser, ['@youtube', '@netflix'], {
        time: localTime('05:59:51').toISOString(),
        changeTimezone: true,
        preferences: { wallpaper: 'classic', themeMode: 'auto', idle: false }
    });
    const inspector = await page.context().newCDPSession(page);
    await inspector.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kathmandu' });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    const stage = page.locator('#stage');
    const value = page.locator('#clock-value');
    const period = page.locator('#clock-period');
    const quote = page.locator('#idle-quote');
    const rain = page.locator('#dusk-rain');
    const settings = action => page.locator('#settings [data-action=' + action + ']');
    const openSettings = () => page.locator('#home [data-action=settings]').click();
    const theme = () => stage.getAttribute('data-theme');

    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'deep_night');
    assert.equal(await value.textContent(), '5:59');
    assert.equal(await period.textContent(), 'AM');
    await key(page, 39);
    await page.clock.runFor(10000);
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'konoha_woods');
    assert.equal(await value.textContent(), '6:00');
    assert.equal(await theme(), 'konoha_woods');
    await current(page, 'home', 'netflix');

    const mutation = await page.evaluateHandle(() => {
        const result = { count: 0 };
        new MutationObserver(records => { result.count += records.length; })
            .observe(document.getElementById('wallpaper'), { attributeFilter: ['src'] });
        return result;
    });
    await page.clock.setSystemTime(localTime('10:59:57'));
    await page.clock.runFor(63000);
    assert.equal(await mutation.evaluate(item => item.count), 0);
    assert.equal(await theme(), 'konoha_woods');
    await page.clock.setSystemTime(localTime('11:59:57'));
    await page.clock.runFor(63000);
    assert.match(await value.textContent(), /^12:0[01]$/);
    assert.equal(await period.textContent(), 'PM');
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'amber_dusk');

    await openSettings();
    assert.equal(await page.locator('#home-clock').isVisible(), false);
    await page.clock.setSystemTime(localTime('18:00:00'));
    await page.clock.runFor(63000);
    assert.equal(await theme(), 'amber_dusk');
    await key(page, 10009);
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'eclipse');
    await page.clock.setSystemTime(localTime('16:00:00'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'amber_dusk');
    assert.equal(await rain.locator('i:visible').count(), 5);
    assert.equal(await page.locator('.drift:visible').count(), 3);
    if (process.env.QA_DIR) {
        await page.waitForFunction(() => getComputedStyle(document.getElementById('scene-curtain')).opacity === '0');
    }
    const streak = rain.locator('i').first();
    const rainTransform = () => streak.evaluate(el => getComputedStyle(el).transform);
    await streak.evaluate(el => {
        const animation = el.getAnimations()[0];
        animation.pause();
        animation.currentTime = 850;
    });
    const firstPose = await rainTransform();
    if (process.env.QA_DIR) await page.screenshot({ path: path.join(process.env.QA_DIR, 'horizon-rain-first-1080.png') });
    await streak.evaluate(el => { el.getAnimations()[0].currentTime = 1050; });
    assert.notEqual(await rainTransform(), firstPose);
    if (process.env.QA_DIR) {
        await page.screenshot({ path: path.join(process.env.QA_DIR, 'horizon-amber-clock-1080.png') });
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.screenshot({ path: path.join(process.env.QA_DIR, 'horizon-amber-clock-720.png') });
    }

    await openSettings();
    await settings('motion').click();
    await key(page, 10009);
    assert.equal(await rain.locator('i:visible').count(), 8);
    await openSettings();
    await settings('motion').click();
    await key(page, 10009);
    assert.equal(await rain.isVisible(), false);
    await openSettings();
    await settings('motion').click();
    await key(page, 10009);
    assert.equal(await rain.locator('i:visible').count(), 5);

    await visibility(page, true);
    await page.clock.setSystemTime(localTime('22:00:00'));
    assert.equal(await theme(), 'amber_dusk');
    await visibility(page, false);
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'deep_night');
    assert.equal(await rain.isVisible(), false);
    assert.equal(await value.textContent(), '10:00');
    assert.equal(await period.textContent(), 'PM');
    await page.clock.setSystemTime(localTime('23:59:57'));
    await page.clock.runFor(63000);
    assert.match(await value.textContent(), /^12:0[01]$/);
    assert.equal(await period.textContent(), 'AM');
    assert.equal(await theme(), 'deep_night');
    await page.clock.setSystemTime(localTime('09:08:00'));
    await page.clock.runFor(63000);
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'konoha_woods');
    assert.match(await value.textContent(), /^9:0[89]$/);
    await inspector.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'deep_night');
    assert.match(await value.textContent(), /^3:2[34]$/);
    await inspector.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kathmandu' });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'konoha_woods');
    assert.equal(await page.evaluate(() => TsukuyomiSceneContent.themeAt(new Date(NaN))), null);

    await page.clock.setSystemTime(localTime('17:59:58'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'amber_dusk');
    await page.locator('#dock button').first().focus();
    await key(page, 13);
    await page.clock.runFor(2000);
    assert.equal(await theme(), 'amber_dusk');
    await page.clock.runFor(1300);
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'eclipse');

    await openSettings();
    assert.equal(await page.locator('[data-value=wallpaper]').textContent(), 'Classic Interactive');
    await settings('wallpaper').click();
    await page.locator('#theme-list').getByRole('button', { name: 'Deep Night' }).click();
    assert.equal(await page.locator('[data-value=themeMode]').textContent(), 'Manual');
    await settings('wallpaper').click();
    await page.locator('#theme-list').getByRole('button', { name: 'Eclipse' }).click();
    await key(page, 10009);
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'eclipse');
    await visibility(page, true);
    await page.clock.setSystemTime(localTime('16:00:00'));
    await visibility(page, false);
    assert.equal(await theme(), 'eclipse');

    await openSettings();
    await settings('idleQuote').click();
    await key(page, 10009);
    const before = await quote.textContent();
    await page.clock.runFor(80000);
    assert.equal(await quote.textContent(), before);
    await openSettings();
    await settings('idleQuote').click();
    await settings('idle').click();
    await settings('themeMode').click();
    await page.clock.setSystemTime(localTime('17:59:12'));
    await key(page, 10009);
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'amber_dusk');
    const idleStart = await quote.textContent();
    await page.clock.runFor(38000);
    assert.equal(await stage.evaluate(el => el.classList.contains('cinematic-idle')), true);
    assert.equal(await page.locator('#home-clock').isVisible(), true);
    assert.equal(await value.textContent(), '5:59');
    assert.equal(await quote.textContent(), idleStart);
    await page.clock.runFor(12300);
    await page.waitForFunction(() => document.getElementById('stage').dataset.theme === 'eclipse');
    assert.equal(await stage.evaluate(el => el.classList.contains('cinematic-idle')), true);
    assert.equal(await value.textContent(), '6:00');
    assert.equal(await period.textContent(), 'PM');
    const focus = await page.locator(':focus').getAttribute('data-action');
    await key(page, 39);
    await current(page, 'home', focus);
    assert.equal(await page.locator('#home-clock').isVisible(), true);

    await openSettings();
    await settings('motion').click();
    await settings('motion').click();
    await key(page, 10009);
    await page.clock.runFor(39000);
    assert.equal(await stage.evaluate(el => el.classList.contains('caption-simple')), true);
    assert.equal(await rain.isVisible(), false);
    await page.close();
}

function testCaptionLibrary() {
    const sandbox = { window: {}, document: { getElementById: () => ({}) } };
    for (const source of ['eternal-art.js', 'scene-content.js']) {
        runInNewContext(fs.readFileSync(path.join(testRoot, 'app', source), 'utf8'), sandbox);
    }
    const { captions, captionDeck } = sandbox.window.TsukuyomiSceneContent;
    assert.deepEqual(Object.keys(captions), ['normal', 'night', 'forest', 'dusk', 'classic']);
    const unique = new Set();
    for (const lines of Object.values(captions)) {
        assert.equal(lines.length, 28);
        for (const line of lines) {
            assert.equal(unique.has(line), false);
            unique.add(line);
        }
    }
    assert.equal(unique.size, 140);
    for (const [id, theme] of Object.entries(sandbox.window.TsukuyomiEternalArt.themes)) {
        assert.equal(id, theme.id);
        assert.equal(theme.captions.length, 20);
        for (const line of theme.captions) {
            assert.ok(!unique.has(line));
            unique.add(line);
        }
        const pack = path.join(testRoot, 'themes', id);
        const manifest = JSON.parse(fs.readFileSync(path.join(pack, 'manifest.json'), 'utf8'));
        const source = fs.readFileSync(path.join(pack, manifest.art.wallpaper));
        assert.deepEqual(fs.readFileSync(path.join(testRoot, 'app', theme.wallpaper)), source);
    }
    assert.equal(unique.size, 520);
    for (const lines of [...Object.values(captions),
        ...Object.values(sandbox.window.TsukuyomiEternalArt.themes).map(theme => theme.captions)]) {
        const take = captionDeck(lines);
        const expected = Array.from(lines).sort();
        const recent = [];
        for (let refill = 0; refill < 12; refill++) {
            const cycle = lines.map(() => {
                const line = take();
                assert.ok(!recent.includes(line), 'Caption repeated within the last five reads');
                recent.push(line);
                if (recent.length > 5) recent.shift();
                return line;
            });
            if (!refill) assert.equal(cycle[0], lines[0]);
            assert.deepEqual(Array.from(cycle).sort(), expected);
        }
    }
}

function testShinobiRegistrations() {
    const sandbox = { window: {} };
    const appRoot = path.join(testRoot, 'app');
    runInNewContext(fs.readFileSync(path.join(appRoot, 'eternal-art.js'), 'utf8'), sandbox);
    const allowlist = JSON.parse(fs.readFileSync(path.join(appRoot, 'eternal-assets.json'), 'utf8'));
    const shinobi = Object.values(sandbox.window.TsukuyomiEternalArt.themes)
        .filter(theme => theme.collection === 'Shinobi Horizons');
    assert.equal(shinobi.length, 10);
    for (const theme of shinobi) {
        const source = path.join(testRoot, 'themes', theme.id);
        const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
        assert.deepEqual(Array.from(theme.focal), manifest.art.focalPoint);
        assert.deepEqual(Array.from(theme.captions),
            JSON.parse(fs.readFileSync(path.join(source, manifest.captions.files.en), 'utf8')));
        assert.equal(theme.idleShade, manifest.presentation.idleShadeOpacity);
        assert.deepEqual(Array.from(theme.effects, entry => entry.id),
            manifest.effects.map(entry => entry.id + (entry.trigger.kind === 'ambientEvent' ? '-event' : '')));
        for (const entry of theme.effects) {
            assert.ok(allowlist.includes(entry.texture));
            assert.ok(fs.statSync(path.join(appRoot, entry.texture)).size > 0);
        }
    }
    const byId = Object.fromEntries(shinobi.map(scene => [scene.id, scene]));
    assert.equal(byId.fractured_sky.weights[3], 5);
    assert.equal(byId.rain_without_end.weights[3], 5);
    const rain = byId.rain_without_end.effects.find(entry => entry.id === 'city_rain');
    assert.equal(rain.preset, 'rain-fall');
    assert.ok(rain.travel[1] > 0 && rain.duration < 4000);
    assert.ok(!allowlist.includes('assets/eternal/rain_without_end/window_glow.png'));
}

function testRotationPolicy() {
    let draw = 0;
    let saved;
    const sandbox = {
        window: { localStorage: { getItem: () => JSON.stringify(saved), setItem: (_, value) => {
            saved = JSON.parse(value);
        } } },
        Math: Object.assign(Object.create(Math), { random: () => draw })
    };
    for (const source of ['eternal-art.js', 'rotation.js']) {
        runInNewContext(fs.readFileSync(path.join(testRoot, 'app', source), 'utf8'), sandbox);
    }
    const { choose, committed, due, fail, foreground, reset } = sandbox.window.TsukuyomiRotation;
    const date = { getTime: () => 123, getHours: () => 8 };
    const eligible = new Set();
    const shuffle = new Set();
    for (let value = 0; value < 1000; value++) {
        draw = value / 1000;
        eligible.add(choose(date, 'adaptive', 'night', 0));
        shuffle.add(choose(date, 'shuffle', 'night', 0));
    }
    assert.ok(eligible.has('nine_tailed_dawn'));
    assert.ok(!eligible.has('crimson_moon'));
    assert.ok(!eligible.has('rinnegan_reckoning'));
    assert.ok(!shuffle.has('classic') && !shuffle.has('night'));
    assert.equal(shuffle.size, 22);
    const catalog = sandbox.window.TsukuyomiEternalArt;
    const automatic = Object.assign({}, catalog.legacy, catalog.themes);
    for (const [time, band] of [
        ['05:59:00', 3], ['06:00:00', 0], ['11:59:00', 0], ['12:00:00', 1],
        ['17:59:00', 1], ['18:00:00', 2], ['21:59:00', 2], ['22:00:00', 3]
    ]) {
        const expected = Object.entries(automatic).filter(([id, theme]) => id !== 'night' && theme.weights[band]);
        const total = expected.reduce((sum, [, theme]) => sum + theme.weights[band], 0);
        let cumulative = 0;
        for (const [id, theme] of expected) {
            // Sample the center of each expected slice to check its order and weight.
            draw = (cumulative + theme.weights[band] / 2) / total;
            assert.equal(choose(localTime(time), 'adaptive', 'night', 0), id, time);
            cumulative += theme.weights[band];
        }
    }
    assert.equal(choose({ getTime: () => NaN }, 'adaptive', 'night', 0), null);
    draw = 0;
    committed('normal', 1000, 2000);
    assert.equal(saved.due - saved.at, 30 * 60000);
    assert.equal(due(30 * 60000 + 1999), false);
    assert.equal(due(30 * 60000 + 2000), true);
    draw = .99999999999;
    committed('night', 2000, 3000);
    assert.equal(saved.due - saved.at, 75 * 60000);
    assert.deepEqual(saved.recent, ['night', 'normal']);
    foreground(saved.due, 3000);
    assert.equal(due(3000), true);
    reset();
    fail('forest', 0);
    assert.equal(due(59999), false);
    assert.equal(due(60000), true);
    draw = 0;
    assert.notEqual(choose(date, 'shuffle', 'night', 60000), 'forest');
}

async function chooseScene(page, id) {
    const opener = page.locator('#settings [data-action=wallpaper]');
    await opener.click();
    await page.evaluate(id => {
        const target = Array.from(document.querySelectorAll('#theme-list button')).find(el => el.sceneKey === id);
        if (!target) throw new Error('Unknown scene: ' + id);
        target.focus();
        target.click();
    }, id);
    await current(page, 'settings', 'wallpaper');
}

async function checkCaptionWrap(page, captions, id) {
    const tooLong = await page.evaluate(captions => {
        const quote = document.getElementById('idle-quote');
        const stage = document.getElementById('stage');
        const saved = Array.from(quote.childNodes);
        const font = quote.style.fontFamily;
        const idleBefore = stage.classList.contains('cinematic-idle');
        const tooLong = [];
        for (const fallback of [false, true]) {
            quote.style.fontFamily = fallback ? 'Georgia, serif' : font;
            for (const idle of [false, true]) {
                stage.classList.toggle('cinematic-idle', idle);
                for (const text of captions) {
                    quote.textContent = '“' + text + '”';
                    if (quote.offsetHeight > parseFloat(getComputedStyle(quote).lineHeight) * 2 + 1) {
                        tooLong.push({ text, idle, fallback });
                    }
                }
            }
        }
        stage.classList.toggle('cinematic-idle', idleBefore);
        quote.style.fontFamily = font;
        quote.replaceChildren(...saved);
        return tooLong;
    }, captions);
    assert.deepEqual(tooLong, [], id + ' caption wrapping');
}

// Real browser callback timing. Keep the fixture's fake clock disabled for this mode.
async function sampleFrames(page) {
    const runs = [];
    for (let trial = 0; trial < 3; trial++) {
        runs.push(await page.evaluate(() => new Promise((resolve, reject) => {
            const gaps = [];
            let first;
            let previous;
            let handle;
            const timer = setTimeout(() => {
                cancelAnimationFrame(handle);
                reject(new Error('requestAnimationFrame sampling timed out'));
            }, 10000);
            function frame(now) {
                if (first === undefined) first = now;
                if (previous !== undefined) gaps.push(now - previous);
                previous = now;
                if (now - first < 3000) {
                    handle = requestAnimationFrame(frame);
                    return;
                }
                clearTimeout(timer);
                gaps.sort((a, b) => a - b);
                const value = fraction => Number(gaps[Math.ceil(gaps.length * fraction) - 1].toFixed(2));
                resolve({ samples: gaps.length, p50_ms: value(.5), p95_ms: value(.95),
                    max_ms: value(1), over_25_ms: gaps.filter(gap => gap > 25).length });
            }
            handle = requestAnimationFrame(frame);
        })));
    }
    return runs;
}

async function testKagamiTiming(browser) {
    const results = [];
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
        for (const motion of ['static', 'light', 'full']) {
            const page = await fixture(browser, ['@youtube', '@netflix'], {
                viewport, realTime: true,
                preferences: { wallpaper: 'normal', motion, themeMode: 'manual', idle: false,
                    clock: false, idleQuote: false, weather: false }
            });
            try {
                await page.waitForFunction(expected => {
                    const stage = document.getElementById('stage');
                    const wallpaper = document.getElementById('wallpaper');
                    const hair = document.getElementById('scene-hair');
                    return stage.dataset.theme === 'eclipse' && wallpaper.naturalWidth === 1920
                        && !stage.classList.contains('scene-curtained') && hair.hidden === (expected === 'static');
                }, motion);
                await page.evaluate(() => document.fonts.ready.then(() => true));
                const runs = await sampleFrames(page);
                results.push({ viewport, motion, runs });
            } finally {
                await page.close();
            }
        }
    }
    console.log(JSON.stringify({ browser: browser.version(), scene: 'eclipse',
        metric: 'headless_request_animation_frame', results }, null, 2));
}

async function testSceneLayouts(browser) {
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
        const page = await fixture(browser, ['@youtube', '@netflix'], {
            viewport, time: localTime('22:41:00').toISOString(), paused: true,
            preferences: { idleSeconds: 30, clock: true }
        });
        const themes = await page.evaluate(() => ({
            ...TsukuyomiEternalArt.legacy, ...TsukuyomiEternalArt.themes
        }));
        const stage = page.locator('#stage');
        const quote = page.locator('#idle-quote');
        const settle = () => page.evaluate(async () => {
            await document.fonts.ready;
            for (const animation of document.getAnimations()) {
                if (Number.isFinite(animation.effect.getComputedTiming().endTime)) animation.finish();
            }
        });
        const capture = async (id, state) => {
            if (!process.env.QA_DIR) return;
            await settle();
            await page.screenshot({
                path: path.join(process.env.QA_DIR, id + '-' + state + '-' + viewport.height + '.jpg'),
                type: 'jpeg', quality: 84
            });
        };
        for (const [keyName, theme] of Object.entries(themes)) {
            await page.locator('#home [data-action=settings]').click();
            await chooseScene(page, keyName);
            await page.clock.runFor(100);
            await page.waitForFunction(id => {
                const stage = document.getElementById('stage');
                return stage.dataset.theme === id || stage.classList.contains('scene-curtained');
            }, theme.id);
            await page.clock.runFor(500);
            await page.locator('#stage[data-theme=' + theme.id + ']').waitFor();
            await key(page, 10009);
            await page.clock.runFor(1200);
            assert.ok(await page.locator('#wallpaper').evaluate(el => el.naturalWidth === 1920));
            assert.ok(await quote.isVisible());
            await checkCaptionWrap(page, theme.captions || await page.evaluate(
                key => TsukuyomiSceneContent.captions[key], keyName), theme.id);
            await capture(theme.id, 'home');
            await page.clock.runFor(30500);
            assert.equal(await stage.evaluate(el => el.classList.contains('cinematic-idle')), true, theme.id);
            assert.ok(await quote.isVisible());
            await capture(theme.id, 'idle');
            await key(page, 13);
            assert.equal(await stage.evaluate(el => el.classList.contains('cinematic-idle')), false, theme.id);
        }
        await page.close();
    }
}

async function testEternalThemes(browser) {
    const page = await fixture(browser, ['@youtube', '@netflix'], {
        time: localTime('22:41:00').toISOString(), paused: true, mockWeather: true,
        preferences: { idle: false }
    });
    const qa = process.env.QA_DIR;
    const openSettings = () => page.locator('#home [data-action=settings]').click();
    const stage = page.locator('#stage');
    const effects = page.locator('#eternal-atmosphere i:visible, #eternal-character i:visible');
    const eternal = await page.evaluate(() => Object.values(TsukuyomiEternalArt.themes));
    await openSettings();
    await page.locator('#settings [data-action=wallpaper]').focus();
    await key(page, 13);
    await current(page, 'themes', 'choose-theme');
    assert.equal(await page.locator('#theme-list button').count(), 24);
    assert.equal(await page.locator('#theme-collection').textContent(), 'Legacy collection');
    for (let i = 0; i < 11; i++) await key(page, 40);
    await key(page, 39);
    assert.equal(await page.locator(':focus').textContent(), 'Rain Without End');
    assert.equal(await page.locator('#theme-collection').textContent(), 'Shinobi Horizons');
    assert.ok(await page.locator('#theme-list img[src]').count() <= 8);
    assert.ok(await page.locator('#theme-list').evaluate(el => el.scrollTop > 0));
    await key(page, 40);
    await current(page, 'themes', 'back');
    await key(page, 38);
    assert.equal(await page.locator(':focus').textContent(), 'Rain Without End');
    if (qa) await page.screenshot({ path: path.join(qa, 'eternal-picker-1080.png') });
    await key(page, 10009);
    await current(page, 'settings', 'wallpaper');
    const bright = ['nine_tailed_dawn', 'the_fourth_light', 'legacy_of_the_sannin'];
    for (const scene of eternal) {
        await chooseScene(page, scene.id);
        await page.clock.runFor(100);
        await page.waitForFunction(id => {
            const element = document.getElementById('stage');
            return element.classList.contains('scene-curtained') || element.dataset.theme === id;
        }, scene.id);
        await page.clock.runFor(450);
        await page.locator('#stage[data-theme=' + scene.id + ']').waitFor();
        assert.equal(await stage.getAttribute('data-identity'), scene.typography);
        assert.equal(await page.locator('.portrait-eye').count(), 0);
        assert.equal(await page.locator('#home-readout').isVisible(), false);
        assert.equal(await page.locator('#wallpaper').getAttribute('src'), scene.wallpaper);
        const expected = scene.effects.filter(e => !e.event).reduce((sum, e) => sum + e.counts[0], 0);
        assert.equal(await effects.count(), expected);
        const animation = await effects.first().evaluateHandle(el => el.getAnimations()[0]);
        await key(page, 10009);
        assert.equal(await effects.first().evaluate((el, reference) => el.getAnimations()[0] === reference, animation), true);
        await animation.dispose();
        assert.equal(await page.locator('#idle-quote').textContent(), '“' + scene.captions[0] + '”');
        assert.equal(await page.locator('#home-clock').isVisible(), true);
        await page.clock.runFor(1800);
        await page.evaluate(() => document.fonts.ready);
        for (const size of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
            await page.setViewportSize(size);
            await page.evaluate(() => window.dispatchEvent(new Event('resize')));
            await checkCaptionWrap(page, scene.captions, scene.id);
            if (qa && (size.height === 1080 || bright.includes(scene.id))) {
                await page.locator('#idle-quote').evaluate(quote => {
                    quote.getAnimations().forEach(animation => animation.finish());
                });
                await page.screenshot({ path: path.join(qa, scene.id + '-home-' + size.height + '.png') });
                if (size.height === 720 && bright.includes(scene.id)) {
                    await page.evaluate(captions => {
                        const quote = document.getElementById('idle-quote');
                        const longest = captions.reduce((a, b) => a.length >= b.length ? a : b);
                        quote.textContent = '“' + longest + '”';
                        document.getElementById('stage').classList.add('cinematic-idle');
                        for (const layer of document.querySelectorAll('.interface, .shade, #idle-quote')) {
                            layer.getAnimations().forEach(animation => animation.finish());
                        }
                    }, scene.captions);
                    await page.screenshot({ path: path.join(qa, scene.id + '-long-caption-idle-720.png') });
                    await page.evaluate(opener => {
                        document.getElementById('stage').classList.remove('cinematic-idle');
                        document.getElementById('idle-quote').textContent = '“' + opener + '”';
                    }, scene.captions[0]);
                }
            }
        }
        await openSettings();
        const presentation = page.locator('#settings [data-action=motion]');
        await presentation.click();
        const fullCount = scene.effects.filter(e => !e.event).reduce((sum, e) => sum + e.counts[1], 0);
        assert.equal(await effects.count(), fullCount);
        await presentation.click();
        assert.equal(await effects.count(), 0);
        await presentation.click();
    }

    await chooseScene(page, 'rinnegan_reckoning');
    await page.clock.runFor(100);
    await page.waitForFunction(() => document.getElementById('stage').classList.contains('scene-curtained'));
    await page.clock.runFor(450);
    await page.locator('#stage[data-theme=rinnegan_reckoning]').waitFor();
    await page.evaluate(() => { Math.random = () => 0; });
    await page.locator('#settings [data-action=motion]').click(); // Full.
    await key(page, 10009);
    assert.equal(await effects.count(), 9);
    await page.clock.runFor(240500);
    const event = page.locator('[data-effect="ring-event"]');
    assert.equal(await event.count(), 1);
    if (qa) {
        await event.evaluate(el => { el.getAnimations()[0].currentTime = 1720; });
        await page.screenshot({ path: path.join(qa, 'rinnegan-signature-720.png') });
    }
    await openSettings();
    assert.equal(await event.count(), 0);
    assert.equal(await effects.count(), 9);
    if (qa) await page.screenshot({ path: path.join(qa, 'eternal-settings-720.png') });
    await page.locator('#settings [data-action=motion]').click(); // Static.
    assert.equal(await effects.count(), 0);
    await page.locator('#settings [data-action=motion]').click(); // Light.
    await page.locator('#settings [data-action=reduced]').click();
    assert.equal(await effects.count(), 0);
    await page.locator('#settings [data-action=reduced]').click();
    for (let i = 0; i < 3; i++) {
        await visibility(page, true);
        assert.equal(await effects.count(), 0);
        await page.clock.runFor(15000);
        await visibility(page, false);
        assert.equal(await effects.count(), 6);
        assert.equal(await event.count(), 0);
    }
    assert.equal(await page.locator('#eternal-atmosphere i, #eternal-character i').count() <= 11, true);
    await page.close();
}

async function testEternalRotation(browser) {
    const page = await fixture(browser, ['@youtube', '@netflix'], {
        time: localTime('07:00:00').toISOString(), paused: true,
        preferences: { wallpaper: 'night', motion: 'static', idle: false },
        eternal: { base: 'night', baseMode: 'manual', wallpaper: 'night', mode: 'adaptive' }
    });
    const stage = page.locator('#stage');
    const mode = page.locator('#settings [data-action=themeMode]');
    const openSettings = () => page.locator('#home [data-action=settings]').click();
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tsukuyomi.eternal.rotation.v1')));
    await page.waitForFunction(() => document.getElementById('stage').hasAttribute('data-theme'));
    const first = await stage.getAttribute('data-theme');
    const record = await saved();
    assert.ok(record.due - record.at >= 30 * 60000 && record.due - record.at <= 75 * 60000);
    assert.notEqual(first, 'classic');
    await page.reload();
    await page.clock.runFor(100);
    await page.locator('#stage[data-theme=' + first + ']').waitFor();
    assert.deepEqual(await saved(), record);
    await openSettings();
    assert.equal(await mode.locator('span').textContent(), 'Adaptive — Eternal Cycle');
    await page.clock.runFor(76 * 60000);
    assert.equal(await stage.getAttribute('data-theme'), first);
    await key(page, 10009);
    await page.clock.runFor(4000);
    await key(page, 40);
    await page.clock.runFor(7000);
    assert.equal(await stage.getAttribute('data-theme'), first);
    await key(page, 39);
    await current(page, 'home', 'netflix');
    await page.clock.runFor(8200);
    await page.waitForFunction(id => document.getElementById('stage').dataset.theme !== id, first);
    await current(page, 'home', 'netflix');
    const second = await stage.getAttribute('data-theme');
    assert.equal((await saved()).recent.length, 2);
    await page.clock.setSystemTime(localTime('05:00:00'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.clock.runFor(1200);
    assert.equal(await stage.getAttribute('data-theme'), second);
    await openSettings();
    await mode.click();
    assert.equal(await mode.locator('span').textContent(), 'Shuffle');
    await key(page, 10009);
    // Yield to the browser after dispatching the local image request, before
    // advancing across its real load watchdog in this mocked clock.
    await page.clock.runFor(8200);
    await page.waitForFunction(id => document.getElementById('stage').dataset.theme !== id, second);
    await visibility(page, true);
    const beforeSuspend = await saved();
    await page.clock.setSystemTime(new Date(beforeSuspend.due + 12 * 3600000));
    await visibility(page, false);
    await page.clock.runFor(450);
    await page.waitForFunction(last => JSON.parse(localStorage.getItem('tsukuyomi.eternal.rotation.v1')).last !== last,
        beforeSuspend.last);
    const resumed = await saved();
    await page.clock.runFor(120000);
    assert.deepEqual(await saved(), resumed);
    await openSettings();
    await chooseScene(page, 'lunar_sanctuary');
    assert.equal(await mode.locator('span').textContent(), 'Manual');
    const legacy = await page.evaluate(() => JSON.parse(localStorage.getItem('tsukuyomi.preferences.v1')));
    assert.equal(legacy.themeMode, 'manual');
    assert.equal(legacy.wallpaper, 'night');
    await page.close();

    const fresh = await fixture(browser, ['@youtube'], { fresh: true });
    await fresh.waitForFunction(() => document.getElementById('stage').hasAttribute('data-theme'));
    await key(fresh, 38); // Focus utilities.
    await key(fresh, 39);
    await key(fresh, 39);
    await key(fresh, 13); // Dismiss the intro if it is still active, and open Settings.
    await current(fresh, 'settings', 'themeMode');
    assert.equal(await fresh.locator('[data-value=themeMode]').textContent(), 'Adaptive — Eternal Cycle');
    await fresh.close();
}

async function testEternalFailures(browser) {
    const page = await fixture(browser, ['@youtube'], { sceneFailures: true, preferences: { idle: false } });
    const stage = page.locator('#stage');
    const settings = page.locator('#home [data-action=settings]');
    await page.locator('#stage[data-theme=deep_night]').waitFor();
    await settings.click();
    await chooseScene(page, 'violet_sovereign');
    await page.clock.runFor(100);
    await chooseScene(page, 'crimson_guardian');
    await page.locator('#stage[data-theme=crimson_guardian]').waitFor();
    await page.evaluate(() => window.releaseScenes());
    await page.clock.runFor(2800);
    assert.equal(await stage.getAttribute('data-theme'), 'crimson_guardian');
    await chooseScene(page, 'crimson_moon');
    await page.clock.runFor(2700);
    assert.equal(await stage.getAttribute('data-theme'), 'crimson_guardian');
    assert.match(await page.locator('#wallpaper').getAttribute('src'), /crimson_guardian/);
    assert.match(await page.locator('#status').textContent(), /Crimson Moon could not load/);

    const originalFace = await page.evaluate(() => {
        const sheet = Array.from(document.styleSheets).find(sheet => sheet.href && sheet.href.endsWith('/eternal.css'));
        const face = Array.from(sheet.cssRules).find(rule => rule.type === CSSRule.FONT_FACE_RULE &&
            rule.style.getPropertyValue('font-family').includes('Horizon Light'));
        const source = face.style.getPropertyValue('src');
        face.style.setProperty('src', 'url("missing-horizon-light.woff") format("woff")');
        return source;
    });
    await chooseScene(page, 'the_fourth_light');
    await key(page, 10009);
    await page.locator('#stage[data-theme=the_fourth_light]').waitFor();
    await page.waitForFunction(() => Array.from(document.fonts).some(face =>
        face.family.includes('Horizon Light') && face.status === 'error'));
    assert.equal(await page.locator('#home-clock').isVisible(), true);
    const readoutBefore = await page.locator('#home-readout').boundingBox();
    await page.evaluate(source => {
        const sheet = Array.from(document.styleSheets).find(sheet => sheet.href && sheet.href.endsWith('/eternal.css'));
        const face = Array.from(sheet.cssRules).find(rule => rule.type === CSSRule.FONT_FACE_RULE &&
            rule.style.getPropertyValue('font-family').includes('Horizon Light'));
        face.style.setProperty('src', source);
    }, originalFace);
    await page.evaluate(() => document.fonts.load('44px "Horizon Light"'));
    assert.deepEqual(await page.locator('#home-readout').boundingBox(), readoutBefore);
    await current(page, 'home', 'settings');
    await page.close();
}

async function testCaptionLifecycle(browser) {
    const page = await fixture(browser, ['@youtube'], {
        time: localTime('14:00:00').toISOString(), paused: true, mockWeather: true,
        preferences: { wallpaper: 'dusk', idle: false, ambient: false, weather: true }
    });
    const stage = page.locator('#stage');
    const quote = page.locator('#idle-quote');
    const qa = process.env.QA_DIR;
    const isFading = () => stage.evaluate(el => el.classList.contains('caption-out'));
    const frame = async (name, progress) => {
        const opacity = await quote.evaluate((el, progress) => {
            // Seek only the CSS transition. The scene timer remains under Playwright clock control.
            const transition = el.getAnimations().filter(animation => animation.transitionProperty === 'opacity')[0];
            transition.pause();
            transition.currentTime = progress;
            return Number(getComputedStyle(el).opacity);
        }, progress);
        assert.ok(opacity > 0 && opacity < .91, `${name} opacity ${opacity}`);
        if (qa) await page.screenshot({ path: path.join(qa, name + '.png') });
        await quote.evaluate(el => el.getAnimations().forEach(animation => animation.finish()));
    };
    await page.locator('#stage[data-theme=amber_dusk]').waitFor();
    const first = await quote.textContent();
    assert.equal(await page.evaluate(() => weatherRequests.length), 1);
    await page.clock.runFor(45000);
    assert.equal(await page.locator('#clock-value').textContent(), '2:00');
    await key(page, 38);
    await key(page, 40);
    await page.clock.setSystemTime(localTime('14:46:00'));
    await page.evaluate(() => {
        weatherRequests[0].ontimeout();
        window.dispatchEvent(new Event('focus'));
        const request = weatherRequests[1];
        request.status = 200;
        request.responseText = JSON.stringify({
            current_units: { temperature_2m: '°C' },
            current: { time: Math.floor(Date.now() / 1000), temperature_2m: 18, weather_code: 0 }
        });
        request.onload();
    });
    assert.equal(await page.locator('#home-weather').isVisible(), true);
    await page.clock.runFor(8000);
    assert.equal(await quote.textContent(), first);
    assert.equal(await isFading(), false);
    await quote.evaluate(el => el.getAnimations().forEach(animation => animation.finish()));
    await page.clock.runFor(550);
    assert.equal(await isFading(), true);
    assert.equal(await quote.textContent(), first);
    assert.equal(await quote.evaluate(el => getComputedStyle(el).transitionDuration), '0.6s');
    await frame('caption-fade-out-1080', 250);
    await page.clock.runFor(100);
    assert.equal(await quote.textContent(), first);
    await page.clock.runFor(400);
    const second = await quote.textContent();
    assert.notEqual(second, first);
    assert.equal(await quote.evaluate(el => getComputedStyle(el).transitionDuration), '0.76s');
    await frame('caption-fade-in-1080', 270);
    await page.clock.runFor(52600);
    assert.equal(await isFading(), false);
    await page.clock.runFor(550);
    assert.equal(await isFading(), true);
    assert.equal(await quote.textContent(), second);

    await page.evaluate(() => {
        document.querySelector('#home [data-action=settings]').click();
        const scene = document.querySelector('#settings [data-action=wallpaper]');
        const rows = document.querySelectorAll('#theme-list button');
        [4, 0].forEach(index => { scene.click(); rows[index].click(); });
    });
    assert.equal(await isFading(), false);
    await page.clock.runFor(100);
    await page.locator('#stage[data-theme=deep_night]').waitFor();
    const expected = '“The quiet night has its own kind of courage.”';
    assert.equal(await quote.textContent(), expected);
    await key(page, 10009);
    await page.clock.runFor(1200);
    assert.equal(await quote.textContent(), expected);
    await page.close();
}

async function testIdleCaptionTiming(browser) {
    const page = await fixture(browser, ['@youtube'], {
        time: localTime('14:00:00').toISOString(), paused: true,
        preferences: { idleSeconds: 60, ambient: false }
    });
    const stage = page.locator('#stage');
    const quote = page.locator('#idle-quote');
    const fading = () => stage.evaluate(el => el.classList.contains('caption-out'));
    await page.locator('#stage[data-theme=deep_night]').waitFor();
    const first = await quote.textContent();
    await page.clock.runFor(54000);
    assert.equal(await fading(), false);
    const second = await quote.textContent();
    assert.notEqual(second, first);
    await page.clock.runFor(6000);
    assert.equal(await stage.evaluate(el => el.classList.contains('cinematic-idle')), true);
    assert.equal(await quote.textContent(), second);

    await page.clock.runFor(30800);
    assert.equal(await fading(), false);
    assert.equal(await quote.textContent(), second);
    await page.clock.runFor(550);
    assert.equal(await fading(), true);
    await key(page, 13);
    assert.equal(await fading(), false);
    assert.equal(await quote.textContent(), second);
    assert.deepEqual(await page.evaluate(() => calls), []);
    await page.clock.runFor(10000);
    await visibility(page, true);
    await page.clock.fastForward(10 * 60000);
    assert.equal(await quote.textContent(), second);
    assert.equal(await fading(), false);
    await visibility(page, false);
    await page.clock.runFor(10000);
    assert.equal(await fading(), false);
    assert.equal(await quote.textContent(), second);
    await page.clock.runFor(5000);
    assert.notEqual(await quote.textContent(), second);
    await page.close();
}

async function testCaptionStyles(browser) {
    const page = await fixture(browser, ['@youtube'], {
        time: localTime('14:00:00').toISOString(), paused: true, mockWeather: true,
        preferences: { wallpaper: 'dusk', idle: false, ambient: false }
    });
    const quote = page.locator('#idle-quote');
    const stage = page.locator('#stage');
    const qa = process.env.QA_DIR;
    const style = () => quote.evaluate(el => el.firstElementChild.className);
    const selectLegacy = async (key, id) => {
        await chooseScene(page, key);
        await page.clock.runFor(100);
        await page.locator('#stage[data-theme=' + id + ']').waitFor();
    };
    const advance = async draw => {
        await page.evaluate(draw => { Math.random = () => draw; }, draw);
        await page.clock.runFor(53750);
    };
    await page.locator('#stage[data-theme=amber_dusk]').waitFor();
    assert.equal(await quote.textContent(), '“Even at dusk, the path remains before us.”');
    await page.evaluate(() => document.fonts.ready);
    await advance(.2);
    assert.equal(await style(), '');
    await advance(.6);
    assert.equal(await style(), 'caption-reveal');
    assert.deepEqual(await quote.evaluate(el => {
        const child = el.firstElementChild;
        const animation = child.getAnimations()[0];
        animation.pause();
        animation.currentTime = 0;
        return [getComputedStyle(child).transform, animation.effect.getTiming().duration,
            getComputedStyle(child.firstChild).color === getComputedStyle(el).borderLeftColor];
    }), ['matrix(1, 0, 0, 1, 0, 5)', 950, true]);

    for (let i = 0; i < 28 && await style() !== 'caption-stagger'; i++) await advance(.9);
    assert.equal(await style(), 'caption-stagger');
    const staggered = await quote.textContent();
    const tail = quote.locator('.caption-tail');
    assert.ok((await tail.textContent()).length >= 12);
    const [hidden, tailOpacity, delay] = await tail.evaluate(el => {
        const animation = el.getAnimations()[0];
        animation.pause();
        animation.currentTime = 350;
        const hidden = getComputedStyle(el).opacity;
        animation.currentTime = 700;
        const body = el.parentNode.getAnimations()[0];
        body.pause();
        body.currentTime = 700;
        return [hidden, Number(getComputedStyle(el).opacity), animation.effect.getTiming().delay];
    });
    assert.equal(hidden, '0');
    assert.ok(tailOpacity > 0 && tailOpacity < 1);
    assert.equal(delay, 400);

    for (const [width, height] of [[1920, 1080], [1280, 720]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => window.dispatchEvent(new Event('resize')));
        const geometry = await quote.evaluate((el, scale) => {
            const lineHeight = parseFloat(getComputedStyle(el).lineHeight) * scale;
            const box = el.getBoundingClientRect();
            const clock = document.querySelector('#home-readout').getBoundingClientRect();
            const dock = document.querySelector('#dock').getBoundingClientRect();
            return { top: box.top, clockBottom: clock.bottom, bottom: box.bottom, dockTop: dock.top,
                height: box.height, lineHeight, left: box.left, right: box.right };
        }, width / 1920);
        const scale = width / 1920;
        assert.ok(geometry.top > geometry.clockBottom && geometry.bottom < geometry.dockTop &&
            geometry.height <= 2 * geometry.lineHeight + 1 && Math.abs(geometry.left - 112 * scale) < 1 &&
            geometry.right <= 1006 * scale, `${height}p caption safe area ${JSON.stringify(geometry)}`);
        if (qa) {
            await quote.evaluate(el => {
                if (el.parentNode.classList.contains('caption-out')) throw new Error('Unexpected fade-out');
                el.getAnimations().forEach(animation => animation.finish());
            });
            await page.screenshot({ path: path.join(qa, 'caption-stagger-' + height + '.png') });
        }
    }

    const openSettings = () => page.locator('#home [data-action=settings]').click();
    await openSettings();
    await page.clock.runFor(120000);
    assert.equal(await quote.textContent(), staggered);
    assert.equal(await style(), '');
    assert.equal(await quote.evaluate(el => getComputedStyle(el).opacity), '0');
    await page.locator('#settings [data-action=reduced]').click();
    await key(page, 10009);
    await current(page, 'home', 'settings');
    assert.equal(await quote.evaluate(el => getComputedStyle(el).transitionDuration), '0.24s');
    await advance(.6);
    const reduced = await quote.textContent();
    assert.notEqual(reduced, staggered);
    assert.equal(await style(), '');
    assert.equal(await quote.evaluate(el => getComputedStyle(el).transform), 'none');

    await openSettings();
    await selectLegacy('night', 'deep_night');
    assert.equal(await quote.textContent(), '“The quiet night has its own kind of courage.”');
    await selectLegacy('dusk', 'amber_dusk');
    assert.notEqual(await quote.textContent(), reduced);
    assert.notEqual(await quote.textContent(), staggered);
    assert.notEqual(await quote.textContent(), '“Even at dusk, the path remains before us.”');
    const legacy = [['dusk', 'amber_dusk'], ['night', 'deep_night'], ['normal', 'eclipse'],
        ['forest', 'konoha_woods'], ['classic', 'classic']];
    for (const [key, id] of legacy) {
        await selectLegacy(key, id);
        const lines = await page.evaluate(key => TsukuyomiSceneContent.captions[key], key);
        const displayed = await quote.textContent();
        assert.ok(lines.some(line => displayed === '“' + line + '”'), id + ' caption association');
        for (const [width, height] of [[1920, 1080], [1280, 720]]) {
            await page.setViewportSize({ width, height });
            await page.evaluate(() => window.dispatchEvent(new Event('resize')));
            await checkCaptionWrap(page, lines, id);
        }
    }
    await page.locator('#settings [data-action=idleQuote]').click();
    await page.reload();
    assert.equal(await stage.evaluate(el => el.classList.contains('reduced')), true);
    assert.equal(await stage.evaluate(el => el.classList.contains('quote-enabled')), false);
    await page.close();
}

async function testWeather(browser) {
    const page = await fixture(browser, ['@youtube'], {
        time: localTime('12:00:00').toISOString(), mockWeather: true, preferences: { idle: false }
    });
    const display = page.locator('#home-weather');
    const qualifier = page.locator('#weather-qualifier');
    const count = () => page.evaluate(() => weatherRequests.length);
    const idle = page.locator('.cinematic-idle');
    const clock = page.locator('#home-clock');
    const openSettings = async () => {
        if (await idle.count()) await key(page, 13);
        await page.locator('#home [data-action=settings]').click();
    };
    const toggle = () => page.locator('#settings [data-action=weather]').click();
    const chooseCity = () => page.locator('#settings [data-action=weatherCity]').click();
    const goHome = () => key(page, 10009);
    const reply = (index, kind) => page.evaluate(({ index, kind }) => {
        const xhr = weatherRequests[index];
        if (kind === 'timeout') return xhr.ontimeout();
        if (kind === 'offline') return xhr.onerror();
        xhr.status = 200;
        xhr.responseText = kind === 'bad' ? '{"current":null}' : JSON.stringify({
            current_units: { temperature_2m: '°C' },
            current: { time: Math.floor(Date.now() / 1000), temperature_2m: 18.8, weather_code: 61 }
        });
        xhr.onload();
    }, { index, kind });

    assert.equal(await count(), 0);
    assert.equal(await display.isVisible(), false);
    await openSettings();
    await toggle();
    await page.locator('#settings [data-action=clock]').click();
    assert.equal(await count(), 0);
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }));
    await goHome();
    assert.equal(await count(), 0);
    assert.equal(await display.isVisible(), false);
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: true }));
    await page.clock.runFor(60000);
    assert.equal(await count(), 1);
    assert.match(await page.evaluate(() => weatherRequests[0].url), /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=27\.72/);
    assert.equal(await page.evaluate(() => weatherRequests[0].timeout), 7000);
    await reply(0, 'ok');
    assert.equal(await page.locator('#weather-reading').textContent(), '19 °C  ·  Kathmandu');
    assert.equal(await page.locator('#home-clock').isVisible(), false);
    assert.equal(await qualifier.isVisible(), false);
    assert.equal(await page.locator('#weather-symbol').getAttribute('class'), 'weather-rain');
    assert.equal(await display.getByRole('link', { name: 'Open-Meteo' }).getAttribute('href'), 'https://open-meteo.com/');
    assert.deepEqual(await display.getByRole('link', { name: 'Open-Meteo' }).evaluate(el => {
        const box = el.getBoundingClientRect();
        const reading = document.getElementById('weather-reading').getBoundingClientRect();
        return {
            clickable: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === el,
            inline: box.left > reading.right && box.top < reading.bottom && reading.top < box.bottom
        };
    }), { clickable: true, inline: true });
    if (process.env.QA_DIR) {
        await page.screenshot({ path: path.join(process.env.QA_DIR, 'horizon-mocked-weather-1080.png') });
    }
    await visibility(page, true);
    await visibility(page, false);
    assert.equal(await count(), 1);
    assert.equal(await display.isVisible(), true);

    await openSettings();
    await page.locator('#settings [data-action=idle]').click();
    await goHome();
    await page.clock.runFor(31000);
    assert.equal(await idle.count(), 1);
    assert.equal(await clock.isVisible(), false);
    assert.equal(await display.isVisible(), true);
    assert.equal(await count(), 1);
    const launches = await page.evaluate(() => calls.length);
    await key(page, 13);
    assert.equal(await idle.count(), 0);
    assert.equal(await page.evaluate(() => calls.length), launches);

    await openSettings();
    await page.locator('#settings [data-action=clock]').click();
    await goHome();
    assert.equal(await page.locator('#home-clock').isVisible(), true);
    assert.equal(await display.isVisible(), true);
    assert.equal(await count(), 1);
    if (process.env.QA_DIR) {
        await page.screenshot({ path: path.join(process.env.QA_DIR, 'horizon-clock-and-weather-1080.png') });
    }
    await page.clock.runFor(31000);
    assert.equal(await idle.count(), 1);
    assert.equal(await clock.isVisible(), true);
    assert.equal(await display.isVisible(), true);
    assert.equal(await page.locator('#home-readout').evaluate(el => getComputedStyle(el).opacity), '0.8');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.interface')).opacity === '0');
    if (process.env.QA_DIR) {
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.screenshot({ path: path.join(process.env.QA_DIR, 'idle-clock-and-weather-720.png') });
        const longCaption = page.locator('#idle-quote');
        await longCaption.evaluate(el => {
            const longest = Object.keys(TsukuyomiSceneContent.captions)
                .reduce((lines, theme) => lines.concat(TsukuyomiSceneContent.captions[theme]), [])
                .reduce((longest, line) => line.length > longest.length ? line : longest, '');
            el.textContent = '“' + longest + '”';
        });
        const captionBox = await longCaption.boundingBox();
        assert.ok(captionBox.x + captionBox.width < 700 && captionBox.y + captionBox.height < 650);
        await page.screenshot({ path: path.join(process.env.QA_DIR, 'idle-long-caption-720.png') });
    }
    await page.clock.setSystemTime(localTime('12:46:00'));
    await page.clock.runFor(61000);
    assert.equal(await idle.count(), 1);
    assert.equal(await count(), 2);
    await reply(1, 'bad');
    assert.equal(await display.isVisible(), true);
    assert.equal(await qualifier.isVisible(), true);
    await page.clock.setSystemTime(localTime('13:18:00'));
    await page.clock.runFor(61000);
    assert.equal(await count(), 2);
    assert.equal(await display.isVisible(), false);

    await openSettings();
    await chooseCity();
    await goHome();
    assert.equal(await count(), 3);
    assert.match(await page.evaluate(() => weatherRequests[2].url), /latitude=28\.21/);
    await reply(2, 'timeout');
    await page.clock.runFor(61000);
    assert.equal(await count(), 3);

    await openSettings();
    await chooseCity();
    await goHome();
    assert.equal(await count(), 4);
    await reply(3, 'offline');
    await page.clock.runFor(61000);
    assert.equal(await count(), 4);

    await openSettings();
    await chooseCity();
    await goHome();
    assert.equal(await count(), 5);
    await visibility(page, true);
    assert.equal(await page.evaluate(() => weatherRequests[4].aborted), true);
    assert.equal(await page.evaluate(() => weatherRequests[4].onload), null);
    const clockBeforeHide = await clock.textContent();
    await page.clock.fastForward(46 * 60000);
    assert.equal(await clock.textContent(), clockBeforeHide);
    assert.equal(await count(), 5);
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }));
    await visibility(page, false);
    await openSettings();
    await toggle();
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: true }));
    await goHome();
    await page.clock.setSystemTime(localTime('16:00:00'));
    await page.clock.runFor(61000);
    assert.equal(await count(), 5);
    assert.equal(await display.isVisible(), false);
    assert.equal(await idle.count(), 1);
    assert.equal(await clock.isVisible(), true);
    await page.close();
}

const illusionHalo = '#eternal-atmosphere i[data-effect="moon_halo"]';
const illusionTheme = '#stage[data-theme="crimson_moon"]';
const illusionViewports = [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }];
const illusionProfiles = ['static', 'light', 'full', 'reduced'];

function illusionStages() {
    return ['KAGAMI_BASELINE_DIR', 'KAGAMI_ILLUSION_DIR'].map((variable, index) => {
        assert.ok(process.env[variable], variable + ' must point to a staged widget');
        return { label: index ? 'illusion' : 'baseline',
            url: pathToFileURL(path.resolve(process.env[variable], 'index.html')).href };
    });
}

const crimsonSelection = { base: 'night', baseMode: 'manual', wallpaper: 'crimson_moon' };

function illusionPreferences(profile, idle) {
    return { wallpaper: 'night', themeMode: 'manual',
        motion: profile === 'reduced' ? 'light' : profile, reduced: profile === 'reduced',
        idle, idleSeconds: 30, idleQuote: true, weather: false, clock: false };
}

async function checkIllusion(page, variant, profile) {
    await page.locator(illusionTheme).waitFor();
    const moving = profile === 'light' || profile === 'full';
    const selector = illusionHalo;
    if (!moving) {
        assert.equal(await page.locator(selector).count(), 0);
        return;
    }
    const expected = variant === 'illusion' ? 'illusion-veil.png' : 'moon_halo.png';
    await page.waitForFunction(([selector, expected]) => {
        const node = document.querySelector(selector);
        return node && node.style.backgroundImage.includes(expected);
    }, [selector, expected]);
    assert.equal(await page.locator(selector).count(), 1);
    assert.equal(await page.locator('#eternal-atmosphere i[data-effect="dust"]').count(), profile === 'full' ? 4 : 2);
}

async function testKagamiIllusion(browser) {
    const [baseline, candidate] = illusionStages();
    const time = localTime('22:41:00').toISOString();
    const qa = process.env.QA_DIR;
    if (qa) fs.mkdirSync(qa, { recursive: true, mode: 0o700 });
    for (const viewport of illusionViewports) {
        for (const profile of illusionProfiles) {
            for (const stage of [baseline, candidate]) {
                const page = await fixture(browser, ['@youtube', '@netflix'], {
                    app: stage.url, viewport, time, paused: true, deterministic: true,
                    illusionAssets: 'observe', eternal: crimsonSelection, preferences: illusionPreferences(profile, true)
                });
                try {
                    await checkIllusion(page, stage.label, profile);
                    const snapshot = async state => {
                        await page.evaluate(async () => {
                            await document.fonts.ready;
                            for (const animation of document.getAnimations()) {
                                if (animation.effect.target.dataset.effect) {
                                    animation.pause();
                                    await animation.ready;
                                    const timing = animation.effect.getTiming();
                                    animation.currentTime = timing.delay + timing.duration * .56;
                                } else if (Number.isFinite(animation.effect.getComputedTiming().endTime)) {
                                    animation.finish();
                                }
                            }
                        });
                        if (qa) {
                            // Wait for the compositor to settle after seeking the
                            // animation and finishing UI transitions.
                            await page.waitForFunction(() => document.getElementById('wallpaper').naturalWidth === 1920);
                            let previous = await page.screenshot();
                            for (let sample = 0; sample < 4; sample++) {
                                const next = await page.screenshot();
                                if (next.equals(previous)) {
                                    fs.writeFileSync(path.join(qa,
                                        [stage.label, viewport.height, profile, state].join('-') + '.png'), next);
                                    return;
                                }
                                previous = next;
                            }
                            assert.fail('Illusion capture did not settle: ' + [stage.label, viewport.height, profile, state]);
                        }
                    };
                    await current(page, 'home', 'youtube');
                    await page.clock.runFor(1200);
                    await key(page, 39);
                    await current(page, 'home', 'netflix');
                    await key(page, 37);
                    await current(page, 'home', 'youtube');
                    await page.clock.runFor(350);
                    assert.ok(await page.locator('#idle-quote').isVisible());
                    if (stage === candidate && ['light', 'full'].includes(profile)) {
                        const registration = await page.locator(illusionHalo).evaluate(async node => {
                            const { box, crop, canvas, opacity, travel, period } = TsukuyomiIllusion;
                            const style = getComputedStyle(node);
                            const animation = node.getAnimations()[0];
                            animation.pause();
                            await animation.ready;
                            const delay = animation.effect.getTiming().delay;
                            animation.currentTime = delay + period - 1;
                            const start = [Number(style.opacity), new DOMMatrix(style.transform).m41];
                            animation.currentTime = delay + period * .56;
                            const peak = [Number(style.opacity), new DOMMatrix(style.transform).m41,
                                new DOMMatrix(style.transform).m42];
                            return { actual: [node.offsetLeft, node.offsetTop, node.offsetWidth, node.offsetHeight],
                                box, start, peak, opacity, travel, crop, canvas, size: style.backgroundSize,
                                origin: style.transformOrigin, period: animation.effect.getTiming().duration };
                        });
                        assert.deepEqual(registration.actual, registration.box);
                        const matchPose = (actual, expected) => actual.forEach((number, i) => {
                            assert.ok(Math.abs(number - expected[i]) < .001, actual.join(', '));
                        });
                        matchPose(registration.start, [registration.opacity[0] / 1000, 0]);
                        matchPose(registration.peak, [registration.opacity[1] / 1000, ...registration.travel]);
                        assert.equal(registration.period, 25200);
                        assert.equal(registration.origin, '238.5px 258px');
                        for (const [axis, size] of registration.size.split(' ').entries()) {
                            assert.ok(Math.abs(parseFloat(size) - 100 * registration.crop[2 + axis]
                                / registration.canvas[axis]) < .001);
                        }
                    }
                    if (stage === candidate) {
                        assert.equal(await page.evaluate(() => window.illusionRequests),
                            ['static', 'reduced'].includes(profile) ? 0 : 1);
                    }
                    await snapshot('home');
                    await page.clock.runFor(30500);
                    await page.locator('#stage.cinematic-idle').waitFor();
                    await checkIllusion(page, stage.label, profile);
                    assert.ok(await page.locator('#idle-quote').isVisible());
                    await snapshot('idle');
                    await key(page, 39, false);
                    assert.equal(await page.locator('#stage.cinematic-idle').count(), 0);
                    await current(page, 'home', 'youtube');
                    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keyup', { keyCode: 39 })));
                } finally {
                    await page.close();
                }
            }
        }
        const options = { app: candidate.url, viewport, time, paused: true, deterministic: true,
            eternal: crimsonSelection, preferences: illusionPreferences('light', false) };
        for (const failure of ['missing', 'size', 'late']) {
            const page = await fixture(browser, [], { ...options, illusionAssets: failure });
            try {
                await page.clock.runFor(2600);
                await checkIllusion(page, 'baseline', 'light');
                await page.evaluate(() => window.releaseIllusion());
                await page.clock.runFor(2600);
                await checkIllusion(page, 'baseline', 'light');
            } finally {
                await page.close();
            }
        }
        const late = await fixture(browser, [], { ...options, illusionAssets: 'late' });
        try {
            await late.locator('#home [data-action=settings]').click();
            await chooseScene(late, 'lunar_sanctuary');
            await late.clock.runFor(100);
            await late.locator('#stage[data-theme=lunar_sanctuary]').waitFor();
            await late.evaluate(() => window.releaseIllusion());
            await late.clock.runFor(2600);
            assert.equal(await late.locator(illusionHalo).count(), 0);
        } finally {
            await late.close();
        }
        const intro = await fixture(browser, [], {
            ...options, preferences: { ...options.preferences, intro: true }
        });
        try {
            assert.ok(await intro.locator('#transition').isVisible());
            assert.equal(await intro.locator(illusionHalo).count(), 0);
            await intro.clock.runFor(2100);
            await checkIllusion(intro, 'illusion', 'light');
        } finally {
            await intro.close();
        }
        const page = await fixture(browser, ['@youtube'], {
            ...options, preferences: illusionPreferences('static', false)
        });
        try {
            const settings = () => page.locator('#home [data-action=settings]').click();
            const setting = name => page.locator('#settings [data-action=' + name + ']');
            await checkIllusion(page, 'illusion', 'static');
            await settings();
            await setting('motion').click();
            await page.clock.runFor(100);
            await checkIllusion(page, 'illusion', 'light');
            await key(page, 10009);
            await page.clock.runFor(240500);
            const signature = page.locator('[data-effect=moon_halo-event]');
            assert.match(await signature.getAttribute('style'), /crimson_moon\/moon_halo\.png/);
            await settings();
            assert.equal(await signature.count(), 0);
            await setting('reduced').click();
            await checkIllusion(page, 'illusion', 'reduced');
            await setting('reduced').click();
            await checkIllusion(page, 'illusion', 'light');
            for (const id of ['lunar_sanctuary', 'crimson_moon', 'lunar_sanctuary', 'crimson_moon']) {
                await chooseScene(page, id);
                await page.clock.runFor(100);
                await page.locator('#stage.scene-curtained, #stage[data-theme=' + id + ']').waitFor();
                await page.clock.runFor(900);
                await page.locator('#stage[data-theme=' + id + ']').waitFor();
                if (id === 'crimson_moon') await checkIllusion(page, 'illusion', 'light');
                else assert.equal(await page.locator(illusionHalo).count(), 0);
            }
            await key(page, 10009);
            for (let i = 0; i < 2; i++) {
                await visibility(page, true);
                assert.equal(await page.locator(illusionHalo).count(), 0);
                await visibility(page, false);
                await checkIllusion(page, 'illusion', 'light');
            }
            await key(page, 10009);
            await page.locator('#confirm [data-action=exit]').click();
            assert.equal(await page.locator(illusionHalo).count(), 0);
            assert.ok(await page.locator('#transition').isVisible());
            await page.clock.runFor(2100);
            await checkIllusion(page, 'illusion', 'light');
            await page.locator('#dock [data-action=youtube]').first().focus();
            await key(page, 13);
            assert.equal(await page.locator(illusionHalo).count(), 0);
            assert.deepEqual(await page.evaluate(() => window.calls),
                [['http://tizen.org/appcontrol/operation/default', youtube]]);
        } finally {
            await page.close();
        }
    }
    console.log('Crimson Moon Illusion profiles, lifecycle, event, registration and fallback passed at 1080p and 720p.');
}

async function testIllusionTiming(browser) {
    const results = [];
    for (const viewport of illusionViewports) {
        for (const profile of illusionProfiles.slice(0, 3)) {
            for (const stage of illusionStages()) {
                const page = await fixture(browser, ['@youtube', '@netflix'], {
                    app: stage.url, viewport, realTime: true, eternal: crimsonSelection,
                    preferences: { ...illusionPreferences(profile, false), idleQuote: false }
                });
                try {
                    await checkIllusion(page, stage.label, profile);
                    await page.waitForFunction(() => document.getElementById('wallpaper').naturalWidth === 1920);
                    await page.evaluate(() => document.fonts.ready.then(() => true));
                    results.push({ viewport, profile, stage: stage.label, runs: await sampleFrames(page) });
                } finally {
                    await page.close();
                }
            }
        }
    }
    for (let i = 0; i < results.length; i += 2) {
        const [base, candidate] = results.slice(i, i + 2);
        candidate.needs_repeat = candidate.runs.some((run, j) => run.p95_ms > base.runs[j].p95_ms + 2)
            || candidate.runs.reduce((count, run) => count + run.over_25_ms, 0) > 1;
    }
    console.log(JSON.stringify({ browser: browser.version(), metric: 'headless_request_animation_frame', results }, null, 2));
}

async function testKagamiPilot(browser) {
    const stages = ['KAGAMI_BASELINE_DIR', 'KAGAMI_PILOT_DIR'].map(name => {
        assert.ok(process.env[name], name + ' must point to a staged widget');
        return pathToFileURL(path.resolve(process.env[name], 'index.html')).href;
    });
    const crop = '[data-effect="moon_halo"]';
    const event = '[data-effect="moon_halo-event"]';
    const css = 'assets/eternal/crimson_moon/moon_halo.png';

    async function capture(page, mode, phase, expectedCrop, prefix) {
        const poses = await page.evaluate(async ({ phase, css }) => {
            await document.fonts.ready;
            const texture = new Image();
            texture.src = css;
            await texture.decode();
            for (const animation of document.getAnimations()) {
                if (animation.effect.target?.dataset.effect) {
                    animation.pause();
                    animation.currentTime = animation.effect.getTiming().duration * phase;
                } else if (Number.isFinite(animation.effect.getComputedTiming().endTime)) {
                    animation.finish();
                }
            }
            return Array.from(document.querySelectorAll('#eternal-atmosphere i[data-effect^="moon_halo"]'))
                .map(node => {
                    const style = getComputedStyle(node);
                    assertLoaded(style.backgroundImage);
                    return { box: node.getBoundingClientRect().toJSON(), opacity: style.opacity,
                        transform: style.transform, origin: style.transformOrigin,
                        animation: style.animationName, duration: style.animationDuration,
                        backgroundSize: style.backgroundSize, raster: texture.naturalWidth };
                });
            function assertLoaded(url) {
                if (!url.includes(css)) throw new Error('unexpected halo URL: ' + url);
            }
        }, { phase, css });
        assert.equal(poses.length, mode.startsWith('event') ? 2 : 1);
        for (const pose of poses) {
            assert.equal(pose.raster, expectedCrop ? 304 : 384);
            if (expectedCrop) {
                const [w, h] = pose.backgroundSize.split(' ').map(parseFloat);
                assert.ok(Math.abs(w - 304 / 384 * 100) < .001 && w === h, pose.backgroundSize);
            } else {
                assert.equal(pose.backgroundSize, '100% 100%');
            }
            delete pose.raster;
            delete pose.backgroundSize;
        }
        const file = process.env.QA_DIR && path.join(process.env.QA_DIR, prefix + '-' + mode + '.png');
        return { mode, poses, png: (await page.screenshot({ path: file })).toString('base64') };
    }

    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
        const variants = [];
        for (const [index, appUrl] of stages.entries()) {
            const page = await fixture(browser, ['@youtube', '@netflix'], {
                app: appUrl, viewport, paused: true, time: localTime('22:41:00').toISOString(),
                preferences: { wallpaper: 'night', idle: false, clock: false, idleQuote: false },
            });
            const prefix = (index ? 'pilot-' : 'baseline-') + viewport.height;
            const shots = [];
            const snap = (mode, phase) => capture(page, mode, phase, Boolean(index), prefix)
                .then(result => shots.push(result));
            const settings = () => page.locator('#home [data-action=settings]').click();
            const switchTo = async id => {
                await chooseScene(page, id);
                // Wait for real file I/O, then advance through the mocked curtain delay.
                await page.clock.runFor(100);
                await page.locator('#stage.scene-curtained, #stage[data-theme="' + id + '"]').waitFor();
                await page.clock.runFor(900);
                await page.locator('#stage[data-theme="' + id + '"]').waitFor();
            };
            await page.evaluate(() => { Math.random = () => 0; });
            await settings();
            await switchTo('crimson_moon');
            const loop = page.locator(crop);
            const active = await loop.evaluateHandle(node => node.getAnimations()[0]);
            await key(page, 10009); // Home.
            assert.equal(await loop.evaluate((node, ref) => node.getAnimations()[0] === ref, active), true);
            await active.dispose();
            await snap('home', .56);

            await page.clock.runFor(240500);
            assert.equal(await page.locator(event).count(), 1);
            await snap('event-start', .37);
            await snap('event-peak', .71);
            await settings();
            assert.equal(await page.locator(event).count(), 0);
            const motion = page.locator('#settings [data-action=motion]');
            await motion.click(); // Full.
            await key(page, 10009);
            assert.equal(await page.locator('#eternal-atmosphere i[data-effect]').count(), 5);
            await snap('home-full', .32);
            await settings();
            await motion.click(); // Static.
            assert.equal(await loop.count(), 0);
            await motion.click(); // Light.
            const reduced = page.locator('#settings [data-action=reduced]');
            await reduced.click();
            assert.equal(await loop.count(), 0);
            await reduced.click();
            await switchTo('lunar_sanctuary');
            assert.equal(await loop.count(), 0);
            await switchTo('crimson_moon');
            await page.locator('#settings [data-action=idle]').click();
            await key(page, 10009);
            await page.clock.runFor(31000);
            await page.locator('#stage.cinematic-idle').waitFor();
            await snap('idle-after-reentry', .56);
            await key(page, 39);
            assert.equal(await page.locator('#stage.cinematic-idle').count(), 0);
            await visibility(page, true);
            assert.equal(await loop.count(), 0);
            await visibility(page, false);
            assert.equal(await loop.count(), 1);
            variants.push(shots);
            if (!index) await page.close();
            else {
                for (const [a, b] of variants[0].map((shot, i) => [shot, shots[i]])) {
                    assert.equal(a.mode, b.mode);
                    assert.deepEqual(a.poses, b.poses);
                    const delta = await page.evaluate(async ([before, after, boxes]) => {
                        const pixels = async src => {
                            const image = new Image();
                            image.src = 'data:image/png;base64,' + src;
                            await image.decode();
                            const canvas = document.createElement('canvas');
                            canvas.width = image.width;
                            canvas.height = image.height;
                            const context = canvas.getContext('2d');
                            context.drawImage(image, 0, 0);
                            return context.getImageData(0, 0, image.width, image.height);
                        };
                        const { data: a, width } = await pixels(before);
                        const { data: b } = await pixels(after);
                        let max = 0, changed = 0, total = 0, outside = 0;
                        for (let i = 0; i < a.length; i += 4) {
                            const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]),
                                Math.abs(a[i + 2] - b[i + 2]));
                            if (!d) continue;
                            max = Math.max(max, d);
                            total += d;
                            changed++;
                            const x = (i / 4) % width;
                            const y = Math.floor(i / 4 / width);
                            if (!boxes.some(b => x >= b.left - 2 && x <= b.right + 2 &&
                                y >= b.top - 2 && y <= b.bottom + 2)) outside++;
                        }
                        return { max, changed, outside, mean: total / (a.length / 4), pixels: a.length / 4 };
                    }, [a.png, b.png, a.poses.map(pose => pose.box)]);
                    console.log(`KAGAMI ${viewport.height}p ${a.mode} ${JSON.stringify(delta)}`);
                    // The resized background can sample at slightly different
                    // subpixel positions. All other artwork must be pixel-identical.
                    assert.ok(delta.outside === 0 && delta.max <= 10 && delta.mean < .04, JSON.stringify(delta));
                }
                await page.close();
            }
        }
    }
}

async function testKagamiAtlas(browser) {
    const variants = ['KAGAMI_BASELINE_DIR', 'KAGAMI_PILOT_DIR'].map(name => {
        assert.ok(process.env[name], name + ' must point to a staged widget');
        return pathToFileURL(path.resolve(process.env[name], 'index.html')).href;
    });
    const base = {
        paused: true, time: localTime('22:41:00').toISOString(),
        preferences: { wallpaper: 'normal', idle: false, clock: false, idleQuote: false },
    };
    const frame = page => page.locator('#scene-hair').evaluate(node => {
        const x = parseFloat(node.style.backgroundPositionX);
        const y = parseFloat(node.style.backgroundPositionY);
        return Math.round(-x / parseFloat(node.style.width)) +
            8 * Math.round(-y / parseFloat(node.style.height)) + 0;
    });
    const setFrame = async (page, target) => {
        const currentFrame = await frame(page);
        if (currentFrame === target) return;
        const steps = (target + 48 - currentFrame) % 48;
        await page.clock.runFor(Math.max(0, Math.floor((steps - 1) * 3260 / 48)));
        for (let step = 0; step < 18 && await frame(page) !== target; step++) {
            await page.clock.runFor(8);
        }
        assert.equal(await frame(page), target);
    };
    const theme = id => '#stage[data-theme="' + id + '"]';

    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
        for (const [index, appUrl] of variants.entries()) {
            const page = await fixture(browser, ['@youtube', '@netflix'], { ...base, app: appUrl, viewport });
            await page.locator(theme('eclipse')).waitFor();
            const hair = page.locator('#scene-hair');
            const cloak = page.locator('#scene-cloak');
            const resource = index ? 'hair-packed.png' : 'hair.png';
            assert.match(await hair.getAttribute('style'), new RegExp(resource.replace('.', '\.')));
            assert.equal(await cloak.evaluate(node => node.hidden), true);
            await page.evaluate(async () => {
                await document.fonts.ready;
                await Promise.all(Array.from(document.querySelectorAll('#stage [style*="background-image"]'))
                    .filter(node => !node.hidden && node.style.backgroundImage.startsWith('url('))
                    .map(node => {
                        const image = new Image();
                        image.src = node.style.backgroundImage.slice(5, -2);
                        return image.decode();
                    }));
                for (const animation of document.getAnimations()) {
                    if (Number.isFinite(animation.effect.getComputedTiming().endTime)) animation.finish();
                    else {
                        animation.pause();
                        animation.currentTime = 1500;
                    }
                }
            });
            for (const [sample, ordinal] of [0, 7, 8, 47, 0].entries()) {
                await setFrame(page, ordinal);
                const label = (index ? 'pilot-' : 'baseline-') + viewport.height + '-' + sample + '.png';
                await page.screenshot({ path: path.join(process.env.QA_DIR, label) });
            }
            await page.locator('#home [data-action=settings]').click();
            const motion = page.locator('#settings [data-action=motion]');
            await motion.click(); // Full.
            assert.match(await cloak.getAttribute('style'), /cloak\.png/);
            assert.match(await hair.getAttribute('style'), new RegExp(resource));
            await motion.click(); // Static.
            assert.equal(await hair.evaluate(node => node.hidden), true);
            await motion.click(); // Light.
            const reduced = page.locator('#settings [data-action=reduced]');
            await reduced.click();
            assert.equal(await hair.evaluate(node => node.hidden), true);
            await reduced.click();
            for (const [key, id] of [['night', 'deep_night'], ['normal', 'eclipse']]) {
                await chooseScene(page, key);
                await page.clock.runFor(120);
                await page.locator(theme(id)).waitFor();
                assert.match(await hair.getAttribute('style'), new RegExp(id === 'eclipse' ? resource : 'deep_night/hair.png'));
            }
            await page.close();
        }
    }

    for (const brokenAtlas of ['missing', 'size']) {
        const page = await fixture(browser, [], { ...base, app: variants[1], brokenAtlas });
        await page.locator(theme('eclipse')).waitFor();
        assert.match(await page.locator('#scene-hair').getAttribute('style'), /eclipse\/hair\.png/);
        await setFrame(page, 8);
        await page.close();
    }
    console.log('Eclipse atlas frame order, motion profiles, scene transitions and fallback passed.');
}

async function testSpotify(browser) {
    const id = 'rJeHak5zRg.Spotify';
    const native = pathToFileURL(path.resolve(__dirname, '../app/assets/netflix.png')).href;
    for (const iconPath of ['file:///missing-spotify.png', native]) {
        const page = await fixture(browser, [id], { spotify: iconPath });
        const image = page.locator('#dock .app-icon img:visible');
        const expected = 'assets/spotify.png';
        assert.equal(await image.getAttribute('src'), expected);
        assert.equal(await image.evaluate(img => img.naturalWidth), 128);
        assert.equal(await image.evaluate(img => getComputedStyle(img.parentNode).backgroundColor), 'rgb(0, 0, 0)');
        await page.locator('#home [data-action=apps]').click();
        const row = page.locator('#app-list button').filter({ hasText: 'Spotify (TV)' });
        await row.focus();
        assert.equal(await row.locator('img:visible').getAttribute('src'), expected);
        assert.equal(await page.locator('#app-list').getByText('Spotify Service').count(), 0);
        await page.close();
    }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
