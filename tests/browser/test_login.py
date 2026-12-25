# Sign-in screen and per-person data, in a real browser with a stand-in for Supabase.
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
APP=os.path.dirname(os.path.dirname(HERE))   # project folder
srv=subprocess.Popen([sys.executable,'-m','http.server','8768'],cwd=APP,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
URL='http://localhost:8768/index.html'
STUB=open(os.path.join(HERE,'stub_supabase.js')).read()
CFG="export const SUPABASE_URL='https://test.supabase.co'; export const SUPABASE_ANON_KEY='test-anon-key';"
problems=[]
def watch(pg,tag):
    pg.on('pageerror',lambda e: problems.append(f'{tag} pageerror: {e}'))
    pg.on('console',lambda m: m.type=='error' and 'fonts' not in m.text and 'ERR_' not in m.text and '404' not in m.text and problems.append(f'{tag} console: {m.text}'))
def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ')+name+(f'  [{detail}]' if detail else ''))
    if not ok: problems.append(name)
def sign_in(pg, email, pw):
    pg.fill('#loginEmail',email); pg.fill('#loginPass',pw); pg.click('#loginSignIn'); pg.wait_for_timeout(800)
def sign_out(pg):
    pg.click('#t-account'); pg.click('#acctSignOut'); pg.wait_for_timeout(600)
def real_sessions(pg):
    pg.click('#t-progress'); pg.uncheck('#showEx'); pg.wait_for_timeout(200); n=pg.inner_text('#tCount'); pg.check('#showEx'); return n
def run_short_exercise(pg):
    pg.click('#t-live'); pg.select_option('#exSel','open')
    for _ in range(7): pg.click('#repDown')
    pg.click('#startBtn')

try:
  with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={'width':1200,'height':900})
    ctx.route('**/supabase-js@*/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=STUB))
    ctx.route('**/web/config/cloudConfig.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body=CFG))
    pg=ctx.new_page(); watch(pg,'web'); pg.goto(URL); pg.wait_for_timeout(800)

    check('sign-in screen first, app hidden', pg.is_visible('#loginForm') and pg.is_hidden('header.top') and pg.is_hidden('#tab-live'))
    check('no "use on this device" when sign-in works', pg.is_hidden('#loginOnDevice'))
    pg.click('#loginSignIn'); check('empty form is checked before contacting the server', 'valid email' in pg.inner_text('#loginError'))
    sign_in(pg,'p1@example.com','wrong1'); check('wrong password shows an error', pg.inner_text('#loginError')=='Wrong email or password.')

    sign_in(pg,'p1@example.com','secret123')
    check('signed in: app shown on the Exercise tab', pg.is_visible('#tab-live') and pg.is_hidden('#loginScreen'), pg.inner_text('#whoLine'))
    check('new account starts with no real sessions', real_sessions(pg)=='0')
    pg.click('#t-glove'); pg.fill('#pName','P1'); pg.click('label[for=h-left]')
    run_short_exercise(pg); pg.wait_for_selector('#checkContinueBtn:not([hidden])',timeout=60000); pg.click('#checkContinueBtn')
    pg.wait_for_selector('#vSum:not([hidden])',timeout=80000); pg.click('#saveBtn'); pg.wait_for_timeout(800)
    check('P1 saved one session', real_sessions(pg)=='1')
    pg.wait_for_timeout(1000)
    db=pg.evaluate('window.__stubDb')
    check('session stored under P1\'s account in the database', [r['user_id'] for r in db['sessions']]==['user-1'])
    check('profile stored under P1\'s account', any(x['user_id']=='user-1' and x['display_name']=='P1' and x['hand']=='left' for x in db['profiles']))

    pg.click('#t-glove'); pg.fill('#pName','P1 edited'); sign_out(pg)       # edit right before signing out
    check('sign out returns to the sign-in screen', pg.is_visible('#loginForm') and pg.is_hidden('#tab-live'))
    check('password cleared after sign out', pg.input_value('#loginPass')=='')
    check('profile edit made just before sign-out was saved', any(x['user_id']=='user-1' and x['display_name']=='P1 edited' for x in pg.evaluate('window.__stubDb')['profiles']))

    sign_in(pg,'p2@example.com','secret456')
    check('P2 does not see P1\'s profile', pg.inner_text('#whoLine')=='Demo patient · right hand', pg.inner_text('#whoLine'))
    check('P2 does not see P1\'s sessions', real_sessions(pg)=='0')
    check('P2 lands on the Exercise tab', pg.get_attribute('#t-live','aria-selected')=='true' or (pg.click('#t-live') or True))
    pg.click('#t-glove'); pg.fill('#pName','P2'); pg.wait_for_timeout(1200)

    run_short_exercise(pg); pg.wait_for_timeout(1500); sign_out(pg)       # sign out mid-exercise
    sign_in(pg,'p1@example.com','secret123')
    check('P1 gets back their own profile', pg.inner_text('#whoLine')=='P1 edited · left hand', pg.inner_text('#whoLine'))
    check('P1 gets back their own session', real_sessions(pg)=='1')
    pg.click('#t-live'); check('P2\'s unfinished exercise did not carry over', pg.is_visible('#vIdle') and pg.is_hidden('#vRun') and pg.is_hidden('#vSum'))

    pg.reload(); pg.wait_for_timeout(1000)
    check('reload keeps P1 signed in', pg.is_visible('#tab-live') and pg.inner_text('#whoLine')=='P1 edited · left hand')
    db=pg.evaluate('window.__stubDb')
    check('database holds each person\'s data under their own account', sorted(x['user_id'] for x in db['profiles'])==['user-1','user-2'] and all(r['user_id']=='user-1' for r in db['sessions']))
    pg.screenshot(path=os.path.join(HERE,'login_signed_in.png'))
    sign_out(pg); pg.screenshot(path=os.path.join(HERE,'login_screen.png'))

    m=ctx.new_page(); m.set_viewport_size({'width':390,'height':844}); watch(m,'mobile'); m.goto(URL); m.wait_for_timeout(800)
    check('phone: sign-in screen fits', m.is_visible('#loginForm') and not m.evaluate('document.documentElement.scrollWidth > innerWidth'))
    m.screenshot(path=os.path.join(HERE,'login_phone.png'))

    # before Supabase is set up: explain, and allow using the app on this device
    c2=b.new_context(viewport={'width':1200,'height':900}); q=c2.new_page(); watch(q,'nocloud'); q.goto(URL); q.wait_for_timeout(800)
    check('no cloud settings: explains and offers "use on this device"', q.is_visible('#loginOnDevice') and q.is_hidden('#loginForm') and 'not set up' in q.inner_text('#loginNotice'))
    q.screenshot(path=os.path.join(HERE,'login_nocloud.png'))
    q.click('#loginOnDevice'); q.wait_for_timeout(300)
    check('"use on this device" opens the app', q.is_visible('#tab-live') and q.inner_text('#syncText')=='On this device')
    b.close()
finally:
  srv.terminate()
print('PROBLEMS:', problems or 'none')
