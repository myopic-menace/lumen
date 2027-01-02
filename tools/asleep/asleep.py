#!/usr/bin/env python3
"""Lumen with the phone asleep: the real APK on a running emulator, its clock set to 7:25 on a made-up morning.
   asleep.py <lumen.apk> <host.apk> <out folder>.  Exit 1 when a check fails. See README.md."""
import json, os, re, subprocess, sys, time
APK, HOST, OUT = sys.argv[1:4]
PKG, F = 'com.ev.lumen', '/data/data/com.ev.lumen/files'
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
results = []

def adb(*a, t=120, ok=True):
    r = subprocess.run(['adb', *a], capture_output=True, text=True, timeout=t)
    if r.returncode and not ok: print('adb', *a, r.stderr[-400:])
    return r.stdout.replace('\r', '')
def sh(c, **k): return adb('shell', c, **k)
def check(name, ok, more=''):
    results.append(bool(ok)); print(('  ok ' if ok else 'FAIL ') + name + (('  [' + str(more)[:600] + ']') if more != '' else ''), flush=True)
def note(s): print('  .. ' + s, flush=True)
def now(): return int(sh('date +%s%3N').strip())
def cat(n): return sh(f'cat {F}/{n} 2>/dev/null')
def js(n):
    try: return json.loads(cat(n) or '{}')
    except ValueError: return {}
def put(n, text):
    p = os.path.join(OUT, 'put.tmp'); open(p, 'w').write(text)
    adb('push', p, '/data/local/tmp/put'); sh(f'cp /data/local/tmp/put {F}/{n}; chown {uid}:{uid} {F}/{n}; restorecon {F}/{n}')
def pid(): return sh(f'pidof {PKG}').strip()
def end():  # as Android does to an app that is not in use: alarms and jobs stay
    sh('input keyevent 3'); time.sleep(1); p = pid()
    if p: sh(f'kill -9 {p}'); time.sleep(2)
def told(): # Lumen sets its alarms and jobs again from its files, as it does when the clock changes
    for r in ('Phone', 'Background'): sh(f'am broadcast -a android.intent.action.TIME_SET -n {PKG}/.{r}')
def asleep():
    sh('dumpsys battery unplug; input keyevent 223'); time.sleep(1)
    s = sh('dumpsys deviceidle force-idle deep').strip()
    if 'IDLE' not in sh('dumpsys deviceidle get deep'): note('the phone would not go to sleep: ' + s)
def awake(): sh('dumpsys deviceidle unforce; dumpsys battery reset; input keyevent 224; wm dismiss-keyguard')
def posted(): return sh(f'dumpsys notification --noredact | grep -A60 "pkg={PKG}"')
def code(k): # as Java's String.hashCode, which numbers a reminder's notification
    h = 0
    for ch in k: h = (31 * h + ord(ch)) & 0xffffffff
    return h - (1 << 32) if h >> 31 else h
def in_shade(*keys): l = sh('cmd notification list'); return [k for k in keys if f'|{PKG}|{code(k)}|' in l]
def until(f, secs, step=3):
    t = time.time()
    while time.time() - t < secs:
        v = f()
        if v: return v
        time.sleep(step)
    return None
def clock(): return time.strftime('%H:%M:%S', time.gmtime((now() - 7 * 3600000) / 1000))

def boot():
    subprocess.run(['adb', 'wait-for-device'], timeout=300)
    until(lambda: sh('getprop sys.boot_completed').strip() == '1', 300)
    adb('root'); time.sleep(3); subprocess.run(['adb', 'wait-for-device'], timeout=60)

boot()
sh('settings put global auto_time 0; settings put global auto_time_zone 0; cmd alarm set-timezone America/Denver; setprop persist.sys.timezone America/Denver; settings put global hide_error_dialogs 1; svc power stayon false; settings put system screen_off_timeout 1800000')
adb('install', '-r', '-g', APK, t=300, ok=False); adb('install', '-r', HOST, t=300, ok=False)
# The latest 7:25 in Denver that has passed. The made-up clock must never run ahead of the real one: after the restart the phone
# is back on the real time, and a reminder for then would already be hours old when it is set.
day = time.strftime('%Y-%m-%d', time.gmtime(time.time() - (14 * 60 + 25) * 60)); print('the morning of', day)
import calendar
T0 = calendar.timegm(time.strptime(day + ' 14:25', '%Y-%m-%d %H:%M'))
sh(f'date -u @{T0}'); note('the clock says ' + sh('date').strip())
sh(f'am start -W -n {PKG}/.MainActivity'); time.sleep(12); end()
uid = sh(f'stat -c %u {F}').strip()
seed = os.path.join(OUT, 'seed')
subprocess.run(['node', os.path.join(HERE, 'seed.js'), str(now()), seed], check=True, env=dict(os.environ, TZ='America/Denver'))
sh(f'mkdir -p {F}/ring {F}/secrets; chown {uid}:{uid} {F}/ring {F}/secrets; restorecon -R {F}; rm -f {F}/errors.log {F}/reminders.json')
for n in ('state.json', 'widget.json', 'ring/events.txt'): put(n, open(os.path.join(seed, n)).read())
def ring(ago_min, was='1'):
    put('ring/lastSync', str(now() - int(ago_min * 60000))); put('ring/savedSync', was)
put('secrets/ring_key', 'x:y'); put('ring/paired', '1'); put('ring/battery', '80'); ring(1)
g = sh('appwidget grantbind --package asleep.host --user 0 2>&1')
r = sh('am instrument -w asleep.host/.Host'); check('two widgets are on the home screen', 'bound=2' in r, '' if 'bound=2' in r else g + r)

print('▸ A reminder while the phone sleeps')
at = now() + 75000
put('bg.json', json.dumps({'move': {'on': False}, 'morning': {'on': False}, 'hr': {'on': False}}))
put('reminders.json', json.dumps({'bundle': 0, 'zone': 'America/Denver', 'items': [{'at': at, 'key': 'n:test', 'title': 'Made-up reminder', 'text': 'x'},
    {'at': at, 'key': f's:gone:{day}:morning', 'title': 'No longer needed', 'text': 'x', 'taken': True}]}))
told(); end(); asleep()
got = until(lambda: 'Made-up reminder' in posted() and now(), 240)
check('it comes within half a minute of its time', got and got - at < 30000, f'{(got - at) / 1000:.0f} s after' if got else 'never')

print('▸ The morning read while the phone sleeps, with a glass tapped on the widget before')
awake(); sh(f'am broadcast -a com.ev.lumen.WATER -n {PKG}/.Phone'); time.sleep(2)
check('the tap waits for Lumen', len(js('actions.json').get('items', [])) == 1, cat('actions.json'))
m = (now() - 7 * 3600000) // 60000 % 1440 + 3
ring(1)
put('bg.json', json.dumps({'move': {'on': False}, 'morning': {'on': True, 'at': m, 'summary': True}, 'busyUntil': 0, 'hr': {'on': False}}))
told(); end(); asleep()
due = (now() // 86400000) * 86400000 + (m + 420) * 60000
note(f'due {m // 60}:{m % 60:02d}, now {clock()}'); note('alarms: ' + ' | '.join(re.findall(r'act=com.ev.lumen\.\w+', sh('dumpsys alarm | grep -A4 com.ev.lumen'))[:6]))
got = until(lambda: re.search(r'Readiness \d+ · Sleep \d+', posted()) and now(), 420)
check('the summary comes within two minutes of its time', got and got - due < 120000, f'{(got - due) / 1000:.0f} s after' if got else 'not in the 4 minutes after it')
if not got:
    awake(); w = now(); got = until(lambda: re.search(r'Readiness \d+ · Sleep \d+', posted()) and now(), 300)
    note(f'picked up at {clock()}: ' + (f'it came {(got - w) / 1000:.0f} s later' if got else 'still nothing'))
w = js('widget.json'); st = js('state.json')
check('the night is saved', (st.get('days', {}).get(day) or {}).get('total', 0) > 6 * 3600)
check('the widgets show this morning', w.get('scores', {}).get('day') == day and w['scores']['cells'][0]['v'] != '–', json.dumps(w.get('scores'))[:200])
check('the glass is in the records once, and on the widget', len([e for e in st.get('log', []) if e.get('type') == 'water']) == 1 and not js('actions.json').get('items') and w.get('water', {}).get('total', 0) > 0, json.dumps(w.get('water')) + cat('actions.json'))

def ticks(p): 
    s = sh(f'cat /proc/{p}/stat').rsplit(')', 1)[-1].split(); return int(s[11]) + int(s[12]) if len(s) > 13 else 0
def page(): return [l.split()[1] for l in sh('ps -A -o USER,PID,NAME').splitlines() if 'webview' in l and 'sandboxed' in l]
def day_read(name, close=True):
    awake()
    if close: end()
    ring(0)
    put('bg.json', json.dumps({'move': {'on': False}, 'morning': {'on': False}, 'busyUntil': 0, 'hr': {'on': True, 'from': 0, 'to': 1439, 'bpm': 0, 'alert': False}}))
    told(); time.sleep(3); sh('input keyevent 223'); made = js('widget.json').get('made', 0)
    note(name + ': ' + sh(f'cmd jobscheduler run -f {PKG} 43').strip()); return made

print('▸ A daytime read fills in the widgets')
made = day_read('run'); t = time.time(); top = {}
def filled():
    for p in [pid()] + page(): 
        if p: top[p] = ticks(p)
    return js('widget.json').get('made', 0) > made and ring_saved()
def ring_saved(): return cat('ring/savedSync').strip() == cat('ring/lastSync').strip()
got = until(filled, 100, 0.5)
check('without Lumen being opened', got, f'{time.time() - t:.0f} s, work: ' + ', '.join(f'{v / 100:.1f} s' for v in top.values()))
time.sleep(4); check('the next read is set', 'com.ev.lumen' in sh(f'dumpsys jobscheduler | grep "/43: "'), '')

print('▸ The same with Lumen still open behind another app, and a glass tapped there')
def glasses(): return len([e for e in js('state.json').get('log', []) if e.get('type') == 'water'])
def front(): sh(f'am start -W -n {PKG}/.MainActivity'); time.sleep(10)
had = glasses(); end(); was = in_shade(f's:gone:{day}:morning', 'n:test'); front(); sh('input keyevent 3'); time.sleep(2); p = pid()
sh(f'am broadcast -a com.ev.lumen.WATER -n {PKG}/.Phone'); time.sleep(1)
made = day_read('run', False); until(filled, 60, 0.5)
check('the glass is saved in the background', glasses() == had + 1 and not js('actions.json').get('items'), f'{had} before, {glasses()} now')
front(); sh('input keyevent 3'); time.sleep(3)
check('opening Lumen takes down the reminder that is no longer needed, and no other', f's:gone:{day}:morning' in was and in_shade(f's:gone:{day}:morning', 'n:test') == ['n:test'], f'{was} before, now: ' + sh('cmd notification list'))
check('and still there after Lumen was opened and left again', glasses() == had + 1 and pid() == p, f'{glasses()} glasses' + ('' if pid() == p else ', but Lumen had been ended meanwhile'))

print('▸ Android takes the page\'s memory back halfway')
made = day_read('run'); killed = until(lambda: page() and sh('kill -9 ' + ' '.join(page())) is not None, 60, 0.05)
p = pid(); time.sleep(8)
if killed and not js('widget.json').get('made', 0) > made: check('Lumen itself lives on', pid() == p and p, cat('errors.log')[-300:])
else: note('the page was done before it could be ended')

print('▸ Steps counted for the move nudge')
sens = sh('dumpsys sensorservice | grep -i "step"'); has = 'step_counter' in sens.lower() or 'step counter' in sens.lower()
if has:
    put('bg.json', json.dumps({'move': {'on': True, 'after': 60, 'from': 0, 'to': 1439, 'steps': 50}, 'morning': {'on': False}, 'hr': {'on': False}})); end(); sh('input keyevent 223')
    sh(f'am broadcast -a com.ev.lumen.MOVE_CHECK -n {PKG}/.Background'); time.sleep(12); check('a closed Lumen gets a count', js('move.json').get('samples'), cat('move.json') + sens[:200])
else: note('this emulator has no step counter')

print('▸ After a restart')
put('bg.json', json.dumps({'move': {'on': False}, 'morning': {'on': True, 'at': 450, 'summary': True}, 'hr': {'on': True, 'from': 0, 'to': 1439}}))
real = int(time.time() * 1000); items = [{'at': x + 15000, 'key': f'n:r{i}', 'title': 'Came due while off', 'text': 'x'} for i, x in enumerate((real, now()))]
put('reminders.json', json.dumps({'bundle': 0, 'zone': 'America/Denver', 'items': items})); told(); end()
open(os.path.join(OUT, 'errors.log'), 'w').write(cat('errors.log')); sh('sync'); adb('reboot'); time.sleep(20); boot(); sh('input keyevent 82')
check('the reminder that came due while it was off shows', until(lambda: 'Came due while off' in posted(), 150), '')
al = sh(f'dumpsys alarm | grep -B1 -A3 "{PKG}"'); jobs = sh('dumpsys jobscheduler | grep "com.ev.lumen/"')
check('the morning read and the daytime reads are set again', '/41' in jobs and '/43' in jobs, jobs[:200] if '/41' not in jobs else '')
put('actions.json', '{"items":[{"type":"wat'); front()
check('a damaged list of taps is set aside instead of stopping every later reminder', until(lambda: 'wat' in cat('actions-damaged.json') and not cat('actions.json').endswith('wat'), 60), cat('actions.json'))
print('Lumen\'s own list of errors:'); print(cat('errors.log')[-3000:])
print(f'{sum(results)} of {len(results)} passed'); sys.exit(0 if all(results) else 1)
