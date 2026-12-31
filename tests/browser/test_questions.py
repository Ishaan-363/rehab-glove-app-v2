# Browser test for the hand questions: answering sets the level, the limit line, the database row,
# the "see a therapist" block, and the limited opening during an exercise.
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
APP=os.path.dirname(os.path.dirname(HERE))
srv=subprocess.Popen([sys.executable,'-m','http.server','8768'],cwd=APP,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
STUB=open(os.path.join(HERE,'stub_supabase.js')).read()
CFG="export const SUPABASE_URL='https://test.supabase.co'; export const SUPABASE_ANON_KEY='test-anon-key';"
problems=[]
def check(ok, what):
    print(('OK   ' if ok else 'FAIL ')+what)
    if not ok: problems.append(what)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1200,'height':900}); pg=ctx.new_page()
    pg.on('pageerror',lambda e: problems.append(f'pageerror: {e}'))
    ctx.route('**/supabase-js@*/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=STUB))
    ctx.route('**/web/config/cloudConfig.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body=CFG))
    pg.goto('http://localhost:8768/index.html'); pg.wait_for_timeout(800)
    pg.fill('#loginEmail','p1@example.com'); pg.fill('#loginPass','secret123'); pg.click('#loginSignIn'); pg.wait_for_timeout(800)

    card=pg.inner_text('#setupCard'); print('checklist:', card.replace('\n',' | '))
    check(pg.is_visible('#setupCard') and 'Calibrate the glove' in card and 'Not needed for the demo glove' in card, 'checklist shows on the Exercise tab; calibration not needed for the demo')
    pg.click('#setupSteps button[data-goto="questions"]'); pg.wait_for_timeout(700)
    check(pg.evaluate('document.body.dataset.tab')=='glove' and 'flash' in pg.get_attribute('#hqPanel','class'), '"Answer now" jumps to the hand questions and highlights them')
    check('needed' in pg.get_attribute('#calPanel','class'), 'calibration panel is highlighted until done')
    pg.click('#calOpen'); pg.click('#calFist'); pg.wait_for_timeout(200)
    check('Calibrated' in pg.inner_text('#calNote') and 'needed' not in pg.get_attribute('#calPanel','class'), 'after calibrating: date shown, highlight gone')
    pg.click('#t-live'); pg.wait_for_timeout(200)
    note=pg.inner_text('#limitNote'); print('limit line before:', note)
    check('Thumb 40%' in note and 'Glove tab' in note, 'unanswered: exercise opens to 40% and points to the Glove tab')
    pg.click('#t-glove'); pg.wait_for_timeout(200)
    check(pg.locator('#hqFields select').count()==4, 'four questions shown')
    check('level 1' in pg.inner_text('#hqResult'), 'unanswered result says level 1')

    pg.select_option('#hq-since','3to12'); pg.select_option('#hq-stiffness','very'); pg.select_option('#hq-opening','half'); pg.select_option('#hq-pain','no')
    res=pg.inner_text('#hqResult'); print('result:', res.replace('\n',' | '))
    check('Starting level 2' in res and '60%' in res, 'halfway + very tight = level 2 (60%)')
    check('plan-ok' in pg.get_attribute('#hqResult','class'), 'result is shown as OK')
    pg.click('#t-live'); pg.wait_for_timeout(200)
    check(not pg.is_visible('#setupCard'), 'checklist disappears once everything is done'); pg.click('#t-glove')
    pg.wait_for_timeout(1200)
    rows=pg.evaluate("localStorage.getItem('__stubDb')")
    check('"hand_answers":{"since":"3to12","stiffness":"very","opening":"half","pain":"no"}' in rows, 'answers saved to the account (hand_answers column)')

    pg.select_option('#hq-pain','yes'); res=pg.inner_text('#hqResult')
    check('therapist' in res and 'plan-bad' in pg.get_attribute('#hqResult','class'), 'pain = see a therapist, shown in red')
    pg.click('#t-live'); pg.wait_for_timeout(200)
    label=lambda i: pg.click(f'label[for={i}]')
    label('m-passive'); pg.click('#startBtn'); pg.wait_for_timeout(300)
    check(pg.is_visible('#vIdle') and 'therapist' in pg.inner_text('#toast'), 'Passive mode is blocked with a message')
    label('m-active'); pg.click('#startBtn'); pg.wait_for_timeout(300)
    check(pg.is_visible('#vRun'), 'On my own mode still starts'); pg.click('#stopBtn'); pg.wait_for_timeout(300)
    check(pg.is_visible('#vIdle'), 'stopping before the first rep goes back to the setup screen')
    if pg.is_visible('#discardBtn'): pg.click('#discardBtn')

    pg.click('#t-glove'); pg.select_option('#hq-pain','no'); pg.click('#t-live'); pg.wait_for_timeout(200)
    label('m-passive'); pg.click('#startBtn')
    pg.wait_for_function("document.querySelector('#prompt').textContent.startsWith('Hold')", timeout=20000)
    pg.wait_for_timeout(300)
    vals=[int(pg.inner_text(f'#bv{i}')) for i in range(5)]; print('opening while holding:', vals)
    check(max(vals)<=62, 'the glove holds the fingers at about 60% open, not 90%')
    pg.click('#stopBtn'); pg.wait_for_timeout(300)

    pg.reload(); pg.wait_for_timeout(1200); pg.click('#t-glove'); pg.wait_for_timeout(200)
    check(pg.input_value('#hq-opening')=='half' and 'level 2' in pg.inner_text('#hqResult'), 'answers are still there after reloading')
    b.close()
finally:
    srv.terminate()
print('PROBLEMS:', problems or 'none')
