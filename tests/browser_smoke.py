"""Optional QA runner; no dependency in the application or npm lockfile."""
import os
import json
import hashlib
import re
import socket
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
base = f'http://127.0.0.1:{port}'
url = base + '/developer-toolbox/'
server = subprocess.Popen(['node', 'scripts/serve.mjs'], cwd=root,
                          env={**os.environ, 'HOST': '127.0.0.1', 'PORT': str(port)})
try:
    for _ in range(50):
        try:
            with urllib.request.urlopen(url, timeout=1) as response:
                assert response.status == 200
            break
        except OSError:
            time.sleep(0.1)
    else:
        raise RuntimeError('Development server not ready')
    with sync_playwright() as p:
        engine = getattr(p, os.getenv('BROWSER', 'chromium'))
        options = {'headless': True}
        if os.getenv('BROWSER_EXECUTABLE'):
            options['executable_path'] = os.environ['BROWSER_EXECUTABLE']
        browser = engine.launch(**options)
        context = browser.new_context(locale='en-US', viewport={'width': 1440, 'height': 900}, color_scheme='light', accept_downloads=True)
        page = context.new_page()
        errors, external = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: external.append(request.url) if not request.url.startswith((base+'/', 'blob:', 'data:')) else None)
        # Legacy manual state is migrated to the system default.
        page.add_init_script("localStorage.setItem('dt.theme', 'dark')")
        page.goto(url)
        assert page.evaluate("document.activeElement !== document.querySelector('main')")
        expect(page.locator('main')).to_have_css('outline-style','none')
        page.locator('main').focus()
        expect(page.locator('main')).to_have_css('outline-style','none')
        page.keyboard.press('Tab')
        assert page.evaluate("document.activeElement !== document.querySelector('main')")
        expect(page.locator('html')).to_have_attribute('data-theme','light')
        assert page.evaluate("localStorage.getItem('dt.theme')") is None
        expect(page.locator('.language-flag-svg')).to_have_count(1)
        expect(page.locator('.language')).to_have_value('0')
        expect(page.locator('.tool-card')).to_have_count(33)
        expect(page.locator('.hero > .local-tag')).to_be_visible()
        for language in ('0','1','2'):
            page.locator('.language').select_option(language)
            for width in (320,390,760,1440):
                page.set_viewport_size({'width':width,'height':900})
                assert page.evaluate('''() => {
                    const hero=document.querySelector('.hero').getBoundingClientRect();
                    const title=document.querySelector('.hero h1').getBoundingClientRect();
                    const local=document.querySelector('.hero .local-tag').getBoundingClientRect();
                    const header=document.querySelector('header').getBoundingClientRect();
                    const sameRow=Math.abs((title.top+title.bottom-local.top-local.bottom)/2)<2;
                    const separate=title.bottom<=local.top+1;
                    return Math.abs(local.right-hero.right)<2 &&
                        (innerWidth>=1000 ? sameRow : sameRow||separate) &&
                        title.top>header.bottom &&
                        (separate||title.right<=local.left+1) &&
                        document.documentElement.scrollWidth<=innerWidth+1;
                }'''), f'Hero alignment at {width}px, language {language}'
        page.locator('.language').select_option('0')
        page.set_viewport_size({'width':1440,'height':900})

        expect(page.locator('.sidebar')).to_be_visible()
        page.locator('.search').fill('JSON pretty')
        expect(page.locator('[data-tool="json-format"]')).to_be_visible()
        page.locator('.search-clear').click()
        expect(page.locator('.tool-card')).to_have_count(33)
        page.locator('[data-tool-star="json-format"]').click()
        page.locator('[data-filter="favorites"]').click()
        expect(page.locator('.tool-card')).to_have_count(1)
        page.locator('[data-tool="json-format"]').click()
        page.locator('#field-input').fill('{"secret":"keep-in-memory","value":123}')
        page.locator('#field-indent').select_option('4')
        expect(page.locator('#copy')).to_be_disabled()
        page.locator('#run').click()
        page.wait_for_function("text => document.querySelector('.result')?.textContent === text",
                               arg='{\n    "secret": "keep-in-memory",\n    "value": 123\n}')
        page.locator('#field-indent').select_option('8')
        page.wait_for_function("text => document.querySelector('.result')?.textContent === text",
                               arg='{\n        "secret": "keep-in-memory",\n        "value": 123\n}')
        page.locator('#field-indent').select_option('2')
        page.wait_for_function("text => document.querySelector('.result')?.textContent === text",
                               arg='{\n  "secret": "keep-in-memory",\n  "value": 123\n}')
        page.locator('.tool-heading .star').click()
        expect(page.locator('#field-input')).to_have_value('{"secret":"keep-in-memory","value":123}')
        expect(page.locator('.result')).to_contain_text('keep-in-memory')
        page.locator('.language').select_option('1')
        expect(page.locator('html')).to_have_attribute('lang','ko')
        expect(page.locator('.result')).to_contain_text('keep-in-memory')
        page.locator('.language').select_option('2')
        expect(page.locator('html')).to_have_attribute('lang','ja')
        page.locator('.language').select_option('1')
        page.locator('.theme-control').click()
        expect(page.locator('html')).to_have_attribute('data-theme','dark')
        expect(page.locator('.theme-control')).to_have_attribute('aria-pressed','true')
        page.locator('.theme-control').click()
        expect(page.locator('html')).to_have_attribute('data-theme','light')
        page.emulate_media(color_scheme='dark')
        expect(page.locator('html')).to_have_attribute('data-theme','dark')
        expect(page.locator('.theme-control')).to_have_attribute('aria-pressed','true')
        page.locator('.theme-control').click()
        expect(page.locator('html')).to_have_attribute('data-theme','light')
        page.evaluate('''() => {
            window.testThemeChanges=0;
            document.addEventListener('dt-theme-changed',()=>window.testThemeChanges++);
        }''')
        page.emulate_media(color_scheme='light')
        page.wait_for_function('window.testThemeChanges >= 1')
        page.emulate_media(color_scheme='dark')
        expect(page.locator('html')).to_have_attribute('data-theme','dark')
        expect(page.locator('.result')).to_contain_text('keep-in-memory')
        # The modal is localized and keeps the current workspace intact.
        license_button = page.locator('.footer-license')
        dialog = page.locator('#license-dialog')
        expect(page.locator('.footer-version')).to_have_text('v' + json.loads((root / 'package.json').read_text())['version'])
        expect(page.locator('#copyright')).to_have_text(
            page.evaluate("'© ' + new Date().getFullYear() + ' SmartSafeHub'"))
        license_button.click()
        expect(dialog).to_be_visible()
        expect(dialog).to_have_accessible_name(re.compile(r'\S'))
        expect(dialog.locator('a[href="./LICENSES/GPL-3.0-or-later.txt"]')).to_be_visible()
        expect(dialog.locator('a[href="./LICENSES/THIRD_PARTY_NOTICES.md"]')).to_be_visible()
        expect(dialog.locator('a[href="./source.tar.gz"]')).to_have_attribute('download','source.tar.gz')
        page.keyboard.press('Escape')
        expect(dialog).not_to_be_visible()
        expect(license_button).to_be_focused()
        license_button.click()
        dialog.locator('.license-close').click()
        expect(dialog).not_to_be_visible()
        license_button.click()
        page.mouse.click(2,2)
        expect(dialog).not_to_be_visible()
        expect(page.locator('#field-input')).to_have_value('{"secret":"keep-in-memory","value":123}')
        expect(page.locator('.result')).to_contain_text('keep-in-memory')
        with page.expect_download() as download:
            page.locator('#download').click()
        assert download.value.suggested_filename == 'json-format.json'
        assert json.loads(download.value.path().read_bytes()) == {'secret': 'keep-in-memory', 'value': 123}
        for width in [1440,1024,768,760,390,320]:
            page.set_viewport_size({'width':width,'height':850})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'Tool overflow at {width}'
        expect(page.locator('#result-jump')).to_be_visible()
        page.locator('#result-jump').click()
        expect(page.locator('#output')).to_be_focused()
        page.locator('#field-input').fill('{')
        expect(page.locator('#status')).to_have_class('status error')
        expect(page.locator('#result-jump')).to_be_visible()
        expect(page.locator('#copy')).to_be_disabled()
        expect(page.locator('.result')).to_have_count(0)
        page.locator('#field-input').fill('{"recovered":1}')
        expect(page.locator('.result')).to_have_text('{\n  "recovered": 1\n}')
        # Typed changes cancel old results and coalesce; IME composition waits.
        page.evaluate('''() => {
            const input=document.querySelector('#field-input');
            input.dispatchEvent(new CompositionEvent('compositionstart'));
            input.value='{"composition":1}';
            input.dispatchEvent(new InputEvent('input',{isComposing:true}));
        }''')
        page.wait_for_timeout(400)
        expect(page.locator('#output')).to_have_attribute('aria-busy','true')
        expect(page.locator('#copy')).to_be_disabled()
        expect(page.locator('.result')).to_contain_text('recovered')
        page.evaluate("document.querySelector('#field-input').dispatchEvent(new CompositionEvent('compositionend'))")
        expect(page.locator('.result')).to_contain_text('composition')
        expect(page.locator('#copy')).to_be_enabled()
        page.locator('.input-panel .panel-head button').last.click()
        expect(page.locator('#field-input')).to_have_value('')
        expect(page.locator('.result')).to_have_count(0)
        page.locator('#field-input').fill('{"notRun":true}')
        page.wait_for_timeout(400)
        expect(page.locator('.result')).to_have_count(0)
        page.locator('.back').click()
        expect(page.locator('.mobile-category')).to_be_visible()
        page.locator('.mobile-category').select_option('all')
        expect(page.locator('.tool-card')).to_have_count(33)
        for width in [320,390,760,768,1024,1440]:
            page.set_viewport_size({'width':width,'height':850})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'Home overflow at {width}'
            assert page.evaluate('''() => {
                const f=document.querySelector('.footer-inner').getBoundingClientRect();
                const l=document.querySelector('.footer-license').getBoundingClientRect();
                const c=document.querySelector('.footer-copyright').getBoundingClientRect();
                const v=document.querySelector('.footer-version').getBoundingClientRect();
                return Math.abs((l.left+l.right-f.left-f.right)/2)<2 && c.right<=l.left && l.right<=v.left;
            }'''), f'Footer alignment at {width}'
            license_button.click()
            expect(dialog).to_be_visible()
            assert page.evaluate('''() => {
                const d=document.querySelector('#license-dialog').getBoundingClientRect();
                return d.left>=0 && d.right<=innerWidth+1 && d.top>=0 && d.bottom<=innerHeight+1;
            }'''), f'Dialog overflow at {width}'
            dialog.locator('.license-close').click()
        # Timestamp is a separate live clock, not an auto-changing conversion input.
        page.locator('[data-tool="timestamp"]').click()
        initial_input = page.locator('#field-input').input_value()
        initial_seconds = page.locator('#clock-seconds').inner_text()
        page.wait_for_function("old => document.querySelector('#clock-seconds').textContent !== old",
                               arg=initial_seconds)
        expect(page.locator('#field-input')).to_have_value(initial_input)
        expect(page.locator('#clock-copy-seconds')).to_be_enabled()
        expect(page.locator('#clock-copy-milliseconds')).to_be_enabled()
        expect(page.locator('#clock-copy-iso')).to_be_enabled()
        page.locator('#field-mode').select_option('milliseconds')
        page.locator('#clock-use-now').click()
        expect(page.locator('#field-input')).to_have_value(re.compile(r'^\d{13}$'))
        expect(page.locator('.result')).to_have_count(0)
        page.locator('#run').click()
        expect(page.locator('#status')).to_have_class('status success')
        snap = page.locator('#field-input').input_value()
        page.wait_for_timeout(1100)
        expect(page.locator('#field-input')).to_have_value(snap)
        for width in [320,390,768,1440]:
            page.set_viewport_size({'width':width,'height':850})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'Timestamp overflow at {width}'
        page.locator('.back').click()
        expect(page.locator('#clock-seconds')).to_have_count(0)
        page.locator('[data-tool="timezone"]').click()
        expect(page.locator('#field-input')).to_have_attribute('type','datetime-local')
        page.locator('#field-input').fill('2026-12-18T09:00')
        page.locator('#field-offset').fill('+09:00')
        page.locator('#field-zone').fill('UTC')
        page.locator('#run').click()
        expect(page.locator('#status')).to_have_class('status success')
        same_instant = page.locator('.result').inner_text()
        page.locator('#field-input').fill('2026-12-18T00:00')
        page.locator('#field-offset').fill('Z')
        expect(page.locator('#status')).to_have_class('status success')
        expect(page.locator('.result')).to_have_text(same_instant)
        for width in [320,390,768,1440]:
            page.set_viewport_size({'width':width,'height':850})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'Datetime picker overflow at {width}'
        page.locator('.back').click()
        page.locator('[data-tool="date"]').click()
        expect(page.locator('#field-input')).to_have_attribute('type','date')
        expect(page.locator('#field-second')).to_have_attribute('type','date')
        expect(page.locator('#field-days')).not_to_be_visible()
        page.locator('#field-input').fill('2024-02-28')
        page.locator('#field-second').fill('2024-03-01')
        page.locator('#run').click()
        expect(page.locator('.result')).to_have_text('2')
        page.locator('#field-mode').select_option('add')
        expect(page.locator('#field-second')).not_to_be_visible()
        expect(page.locator('#field-days')).to_have_attribute('type','number')
        page.locator('#field-days').fill('-1')
        expect(page.locator('.result')).to_have_text('2024-02-27')
        page.locator('#field-mode').select_option('diff')
        expect(page.locator('.result')).to_have_text('2')
        expect(page.locator('#field-second')).to_have_value('2024-03-01')
        page.locator('.back').click()
        page.locator('[data-tool="cidr"]').click()
        expect(page.locator('#field-prefix')).to_have_count(0)
        expect(page.locator('#field-input')).to_have_value('192.168.1.10/24')
        page.locator('#field-input').fill('2001:db8::1/128')
        page.locator('#run').click()
        expect(page.locator('.result')).to_contain_text('"addresses": "1"')
        page.locator('#field-input').fill('192.168.1.10/31')
        expect(page.locator('.result')).to_contain_text('"usableHosts": "2"')
        expect(page.locator('#field-input')).to_have_value('192.168.1.10/31')
        page.locator('#field-input').fill('192.168.1.10/32')
        expect(page.locator('.result')).to_contain_text('"usableHosts": "1"')
        page.locator('#field-input').fill('192.168.1.10/33')
        expect(page.locator('#status')).to_have_class('status error')
        page.locator('.back').click()
        page.locator('[data-tool="color"]').click()
        expect(page.locator('.color-input-wrap #field-input + #color-picker')).to_have_value('#37a583')
        page.locator('#color-picker').fill('#4f46e5')
        expect(page.locator('#field-input')).to_have_value('#4f46e5')
        expect(page.locator('.palette-swatch')).to_have_count(11)
        expect(page.locator('.palette-swatch.base-color')).to_have_attribute('data-color','#4f46e5')
        page.locator('#field-input').fill('rgb(255, 0, 0)')
        expect(page.locator('#color-picker')).to_have_value('#ff0000')
        expect(page.locator('.palette-swatch.base-color')).to_have_attribute('data-color','#ff0000')
        shade = page.locator('.palette-swatch').nth(6).get_attribute('data-color')
        page.locator('.palette-swatch').nth(6).click()
        expect(page.locator('#field-input')).to_have_value(shade)
        expect(page.locator('#color-picker')).to_have_value(shade)
        expect(page.locator('.palette-swatch.base-color')).to_have_attribute('data-color',shade)
        for width in (320,390,768,1440):
            page.set_viewport_size({'width':width,'height':900})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator('#field-input').fill('#oops')
        expect(page.locator('#status')).to_have_class('status error')
        expect(page.locator('.palette-swatch')).to_have_count(0)
        page.locator('.back').click()
        # Verify actual browser worker, text-only rendering and cancellation.
        page.locator('[data-tool="html"]').click()
        page.locator('#field-input').fill('&lt;img src=x onerror=alert(1)&gt;')
        page.locator('#field-mode').select_option('decode')
        page.locator('#run').click()
        expect(page.locator('.result')).to_have_text('<img src=x onerror=alert(1)>')
        expect(page.locator('#output img')).to_have_count(0)
        page.locator('.back').click()
        page.locator('[data-tool="regex"]').click()
        page.locator('#field-input').fill('a'*36+'!')
        page.locator('#field-pattern').fill('(a+)+$')
        page.locator('#run').click()
        expect(page.locator('#status')).to_have_class('status error', timeout=6000)
        page.locator('#field-pattern').fill('a+')
        expect(page.locator('#status')).to_have_class('status success')
        # A hung expression is interrupted when the next edit arrives.
        page.locator('#field-pattern').fill('(a+)+$')
        page.wait_for_timeout(350)
        page.locator('#field-pattern').fill('a')
        expect(page.locator('#status')).to_have_class('status success')
        page.locator('.back').click()
        page.locator('[data-tool="xml-format"]').click()
        page.locator('#field-input').fill('<!DOCTYPE a [<!ENTITY x SYSTEM "https://example.invalid/private">]><a>&x;</a>')
        page.locator('#run').click()
        expect(page.locator('#status')).to_have_class('status error')
        page.locator('#field-input').fill('<a><b/></a>')
        expect(page.locator('#status')).to_have_class('status success')
        page.locator('#field-indent').select_option('4')
        page.wait_for_function("text => document.querySelector('.result')?.textContent === text",
                               arg='<a>\n    <b/>\n</a>')
        expect(page.locator('#status')).to_have_class('status success')
        # Formatting must not change mixed content or xml:space-preserved text.
        mixed_xml = '<p>Hello <b>world</b> !</p>'
        page.locator('#field-input').fill(mixed_xml)
        expect(page.locator('.result')).to_have_text(mixed_xml)
        preserved_xml = '<a xml:space="preserve">  <b/>  </a>'
        page.locator('#field-input').fill(preserved_xml)
        page.wait_for_function("text => document.querySelector('.result')?.textContent === text", arg=preserved_xml)
        page.locator('.back').click()
        page.locator('[data-tool="xml-validate"]').click()
        page.locator('#field-input').fill('<root><child/></root>')
        page.locator('#run').click()
        expect(page.locator('#status')).to_have_class('status success')
        expect(page.locator('.result')).to_contain_text('"valid": true')
        page.locator('#field-input').fill('<root><child></root>')
        expect(page.locator('#status')).to_contain_text('Invalid XML')
        expect(page.locator('#status')).to_have_class('status error')
        expect(page.locator('#copy')).to_be_disabled()
        page.locator('#field-input').fill('<!DOCTYPE root><root/>')
        expect(page.locator('#status')).to_contain_text('DTD and entity declarations are not allowed')
        expect(page.locator('#status')).to_have_class('status error')
        page.locator('#field-input').fill('<root/>')
        expect(page.locator('#status')).to_have_class('status success')
        page.locator('.back').click()
        page.locator('[data-tool="password"]').click()
        page.locator('#run').click()
        expect(page.locator('.result')).to_have_text(re.compile(r'^.{20}$'))
        page.locator('#field-length').fill('12')
        expect(page.locator('.result')).to_have_text(re.compile(r'^.{12}$'))
        for field in ['upper','lower','symbols']:
            page.locator('#field-'+field).uncheck()
        expect(page.locator('.result')).to_have_text(re.compile(r'^\d{12}$'))
        password = page.locator('.result').inner_text()
        page.locator('.language').select_option('2')
        expect(page.locator('.result')).to_have_text(password)
        page.locator('.language').select_option('1')
        page.locator('.back').click()
        page.locator('[data-tool="csv"]').click()
        page.locator('#run').click()
        expect(page.locator('.result')).to_contain_text('Alice')
        page.locator('#field-mode').select_option('json-csv')
        expect(page.locator('#status')).to_have_class('status error')
        page.locator('#field-input').fill('[{"name":"Bob"}]')
        page.wait_for_function("text => document.querySelector('.result')?.textContent === text",
                               arg='"name"\r\n"Bob"')
        with page.expect_download() as download:
            page.locator('#download').click()
        assert download.value.suggested_filename == 'converted.csv'
        assert download.value.path().read_bytes() == b'"name"\r\n"Bob"'
        page.locator('#field-input').fill('[{"name":"queued"}]')
        page.locator('.back').click()
        page.locator('[data-tool="hmac"]').click()
        page.wait_for_timeout(400)
        expect(page.locator('.result')).to_have_count(0)
        page.locator('#field-key').fill('test-secret-never-persist')
        page.locator('#run').click()
        expect(page.locator('#status')).to_have_class('status success')
        page.locator('#field-algorithm').select_option('SHA-512')
        expect(page.locator('.result')).to_have_text(re.compile(r'^[0-9a-f]{128}$'))
        page.locator('#field-key').fill('queued-secret')
        page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}))")
        expect(page.locator('#field-key')).to_have_count(0)
        page.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}))")
        expect(page.locator('#field-key')).to_have_value('')
        page.wait_for_timeout(400)
        expect(page.locator('.result')).to_have_count(0)
        stored = page.evaluate('Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith("dt.")))')
        assert set(stored) <= {'dt.language','dt.favorites','dt.recent'}, stored
        # P1/P2 UI flows, including native file input and safe rendering.
        page.locator('.back').click()
        page.locator('[data-filter="all"]').click()
        page.locator('[data-tool="json-format"]').click()
        page.locator('#import-input').set_input_files({
            'name': 'sample.json', 'mimeType': 'application/json', 'buffer': b'{"x":1}'})
        expect(page.locator('#field-input')).to_have_value('{"x":1}')
        expect(page.locator('.editor-gutter')).to_have_text('1')
        expect(page.locator('.editor-mirror .syntax-key')).to_have_count(1)
        page.locator('#run').click()
        expect(page.locator('.result')).to_contain_text('"x": 1')
        page.locator('#field-input').fill('{\n "x": }')
        expect(page.locator('#error-jump')).to_be_visible()
        page.locator('#error-jump').click()
        assert page.locator('#field-input').evaluate('e => e.selectionStart') == 8
        page.locator('#field-input').fill('{"safe":"<img onerror=alert(1)>"}')
        expect(page.locator('#error-jump')).not_to_be_visible()
        expect(page.locator('.result')).to_contain_text('<img onerror=alert(1)>')
        expect(page.locator('#output img')).to_have_count(0)
        # Simulate a local drop, not a network upload.
        page.locator('#group-input').evaluate("""e => {
            const transfer = new DataTransfer();
            transfer.items.add(new File(['{"dropped":true}'], 'input.json', {type:'application/json'}));
            e.dispatchEvent(new DragEvent('drop', {dataTransfer:transfer,bubbles:true,cancelable:true}));
        }""")
        expect(page.locator('#field-input')).to_have_value('{"dropped":true}')
        expect(page.locator('.result')).to_contain_text('"dropped": true')
        page.locator('.back').click()
        page.locator('[data-tool="base64"]').click()
        page.locator('#field-input').fill('hello')
        page.locator('#run').click()
        expect(page.locator('.result')).to_have_text('aGVsbG8=')
        page.locator('#reverse-result').click()
        expect(page.locator('#field-mode')).to_have_value('decode')
        expect(page.locator('#field-input')).to_have_value('aGVsbG8=')
        expect(page.locator('.result')).to_have_text('hello')
        page.locator('.back').click()
        page.locator('[data-tool="cidr"]').click()
        page.locator('#run').click()
        expect(page.locator('[data-result-key="netmask"]')).to_be_enabled()
        expect(page.locator('.result-row')).to_have_count(8)
        # Clipboard permissions vary; Chromium permits a real user-triggered read/write.
        if os.getenv('BROWSER','chromium') == 'chromium':
            context.grant_permissions(['clipboard-read','clipboard-write'], origin=base)
            page.locator('[data-result-key="netmask"]').click()
            assert page.evaluate('navigator.clipboard.readText()') == '255.255.255.0'
            page.evaluate("navigator.clipboard.writeText('192.168.1.5/32')")
            page.locator('#paste-input').click()
            expect(page.locator('#field-input')).to_have_value('192.168.1.5/32')
            expect(page.locator('.result')).to_contain_text('"usableHosts": "1"')
        page.locator('.back').click()
        page.locator('[data-tool="regex"]').click()
        page.locator('#field-input').fill('abc 123 <img> 456')
        page.locator('#field-pattern').fill(r'(?<number>\d+)')
        page.locator('#run').click()
        expect(page.locator('.regex-highlight')).to_have_count(2)
        page.locator('.regex-match summary').first.click()
        expect(page.locator('.regex-match').first).to_contain_text('123')
        expect(page.locator('#output img')).to_have_count(0)
        page.locator('.back').click()
        page.locator('[data-tool="color"]').click()
        page.locator('#color-picker').fill('#ff0000')
        expect(page.locator('.harmony-swatch')).to_have_count(8)
        expect(page.locator('.contrast-row')).to_have_count(3)
        page.locator('#contrast-picker').fill('#000000')
        expect(page.locator('.contrast-row').last).to_contain_text('5.25:1')
        for width in (320,390,768,1440):
            page.set_viewport_size({'width':width,'height':900})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator('.quick-switch').select_option('cidr')
        expect(page.locator('#field-input')).to_have_value('192.168.1.10/24')
        expect(page.locator('.result')).to_have_count(0)
        page.locator('.back').click()
        page.locator('[data-tool="hash"]').click()
        page.locator('#field-mode').select_option('fileMode')
        expect(page.locator('#run')).to_be_disabled()
        binary = bytes([0,255,13,10])
        page.locator('#hash-file').set_input_files({
            'name':'binary.dat','mimeType':'application/octet-stream','buffer':binary})
        expect(page.locator('#hash-file-name')).to_contain_text('binary.dat')
        page.locator('#run').click()
        expect(page.locator('.result')).to_have_text(hashlib.sha256(binary).hexdigest())
        page.locator('#field-algorithm').select_option('SHA-512')
        expect(page.locator('.result')).to_have_text(hashlib.sha512(binary).hexdigest())
        page.locator('#field-mode').select_option('textMode')
        expect(page.locator('.result')).to_have_text(hashlib.sha512(b'hello').hexdigest())
        page.locator('#field-mode').select_option('fileMode')
        expect(page.locator('#run')).to_be_disabled()
        expect(page.locator('#copy')).to_be_disabled()
        # Reload after a temporary manual change: the system is dark.
        page.locator('.theme-control').click()
        expect(page.locator('html')).to_have_attribute('data-theme','light')
        # Confirm the year refreshes when returning to the page.
        page.evaluate('''() => {
            const OriginalDate=Date;
            window.Date=class extends OriginalDate {
                constructor(...args){super(...(args.length?args:[2042,5,1]));}
            };
            dispatchEvent(new PageTransitionEvent('pageshow'));
            window.Date=OriginalDate;
        }''')
        expect(page.locator('#copyright')).to_have_text('© 2042 SmartSafeHub')
        page.reload()
        expect(page.locator('html')).to_have_attribute('data-theme','dark')
        expect(page.locator('#copyright')).to_have_text(
            page.evaluate("'© ' + new Date().getFullYear() + ' SmartSafeHub'"))
        assert 'keep-in-memory' not in str(stored)
        assert 'test-secret-never-persist' not in str(stored)
        assert not external, external
        assert not errors, errors
        browser.close()
        print('Browser smoke passed')
finally:
    server.terminate()
    server.wait(timeout=5)
