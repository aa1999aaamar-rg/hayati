#!/usr/bin/env python3
"""End-to-end API test for «حياتي». Usage: python3 api_test.py BASE_URL TICK_TOKEN ADMIN_TOKEN
Creates a throwaway account, exercises every table, auth, PIN lock, search, export/import, push, then deletes it."""
import sys, time, json, base64, os, requests, datetime
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization, hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
B, TICK, ADMIN = sys.argv[1].rstrip('/'), sys.argv[2], sys.argv[3]
SINK = sys.argv[4] if len(sys.argv) > 4 else None  # webhook.site token uuid
OK = []; FAIL = []
def check(name, cond, info=''):
    (OK if cond else FAIL).append(name); print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '  -> ' + str(info)[:300]))
TO = 25
S = requests.Session(); S.headers.update({'x-h': '1', 'x-tz': 'Asia/Riyadh', 'user-agent': 'hayati-api-test'})
U = 'qa_' + os.urandom(3).hex(); PW = 'Qa-' + os.urandom(6).hex()
today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date().isoformat()
st = S.get(B + '/api/auth/state', timeout=TO).json(); print('state', st)
# no data visible without auth
r = requests.get(B + '/api/t/items', timeout=TO); check('unauth items -> 401', r.status_code == 401, r.status_code)
r = requests.get(B + '/api/export', timeout=TO); check('unauth export -> 401', r.status_code == 401, r.status_code)
r = requests.post(B + '/api/t/items', json={'title': 'x'}, timeout=TO); check('POST without x-h header -> 403 csrf', r.status_code == 403, r.status_code)
if not st['registration_open']:
    requests.post(B + '/api/ops/reopen-registration', headers={'x-admin-token': ADMIN}, timeout=TO)
r = S.post(B + '/api/auth/register', json={'username': U, 'password': PW}, timeout=TO); check('register', r.status_code == 201, r.text)
check('cookie HttpOnly+Secure', 'HttpOnly' in r.headers.get('set-cookie', '') and ('Secure' in r.headers.get('set-cookie', '') or B.startswith('http://localhost')), r.headers.get('set-cookie'))
r = requests.post(B + '/api/auth/register', json={'username': 'intruder', 'password': 'xxxxxxxxxx'}, headers={'x-h': '1'}, timeout=TO); check('second registration refused (single owner)', r.status_code == 403, r.text)
st = S.get(B + '/api/auth/state', timeout=TO).json(); check('state logged in, registration closed', st['logged_in'] and not st['registration_open'], st)
ids = {}
def add(table, obj):
    r = S.post(B + '/api/t/' + table, json=obj, timeout=TO); j = r.json(); return r.status_code, j
def upd(table, id, obj): r = S.put(B + '/api/t/' + table + '/' + id, json=obj, timeout=TO); return r.status_code, r.json()
def get(table, q=''): r = S.get(B + '/api/t/' + table + q, timeout=TO); return r.status_code, r.json()
def dele(table, id): r = S.delete(B + '/api/t/' + table + '/' + id, timeout=TO); return r.status_code
# items of many types (tasks, events, goals, habits, bills, books, notes, students, meds, custom, basic sections)
types = [('task', 'tasks', {'title': 'مراجعة سورة الملك', 'due': today, 'priority': 3, 'status': 'open', 'tags': ['قرآن'], 'data': {'est': 30}}),
         ('event', 'calendar', {'title': 'موعد الطبيب', 'start_at': today + 'T18:30', 'repeat': None, 'data': {'cat': 'health'}}),
         ('goal', 'goals', {'title': 'حفظ جزء عم', 'status': 'active', 'due': '2026-12-31', 'data': {'period': 'year'}}),
         ('habit', 'habits', {'title': 'المشي ٢٠ دقيقة', 'status': 'active', 'start_at': today, 'data': {'kind': 'build', 'challenge': '30'}}),
         ('bill', 'money', {'title': 'فاتورة الجوال', 'due': today, 'repeat': 'monthly', 'data': {'amount': 99, 'category': 'فواتير'}}),
         ('book', 'library', {'title': 'الرحيق المختوم', 'status': 'reading', 'data': {'author': 'صفي الرحمن المباركفوري', 'pages': 500, 'page': 120}}),
         ('note', 'knowledge', {'title': 'فكرة تطبيق', 'body': 'ملاحظة عن البحث الشامل', 'tags': ['أفكار'], 'fav': 1, 'data': {'kind': 'idea'}}),
         ('student', 'halaqa', {'title': 'عبدالله', 'status': 'active', 'data': {'level': 'جزء عم'}}),
         ('med', 'health', {'title': 'فيتامين د', 'data': {'dose': 'حبة', 'time': '09:00'}}),
         ('entry', 'poetry', {'title': 'قصيدة للمتنبي', 'body': 'نص تجريبي', 'data': {'kind': 'قصيدة أحفظها', 'poet': 'المتنبي'}}),
         ('entry', 'travel', {'title': 'رحلة العُلا', 'due': '2027-01-10', 'data': {'kind': 'رحلة مخططة', 'budget': 3000}})]
for t, sec, o in types:
    o = dict(o, type=t, section=sec); c, j = add('items', o)
    check('create item ' + t + '/' + sec, c == 201 and j['row']['title'] == o['title'], j); ids[t + sec] = j['row']['id']
c, j = add('items', {'type': 'subtask', 'section': 'tasks', 'parent_id': ids['tasktasks'], 'title': 'الآيات ١–١٠', 'status': 'open'}); check('create subtask', c == 201, j); sub = j['row']['id']
c, j = add('items', {'type': 'task', 'section': 'tasks', 'title': 'خطوة ١', 'status': 'open', 'data': {'goal': ids['goalgoals']}}); check('task linked to goal', c == 201, j)
c, j = upd('items', ids['tasktasks'], {'title': 'مراجعة سورة الملك كاملة', 'status': 'done', 'done_at': int(time.time() * 1000)}); check('update task -> done', c == 200 and j['row']['status'] == 'done' and j['row']['title'].endswith('كاملة'), j)
c, j = get('items', '?type=task&not_status=done'); check('filter not_status', c == 200 and all(r['status'] != 'done' for r in j['rows']), j)
c, j = get('items', '?parent_id=' + ids['tasktasks']); check('subtasks by parent', c == 200 and len(j['rows']) == 1, j)
# links between items
r = S.post(B + '/api/links', json={'a': ids['notekbknowledge'] if False else ids['noteknowledge'], 'b': ids['bookbrary'] if False else ids['booklibrary']}, timeout=TO); check('link two items', r.status_code == 200, r.text)
r = S.get(B + '/api/links?id=' + ids['noteknowledge'], timeout=TO).json(); check('read links', len(r['rows']) == 1, r)
# transactions
c, j = add('transactions', {'kind': 'out', 'amount': 45.5, 'category': 'مطاعم ومقاهي', 'note': 'غداء', 'date': today}); check('create expense', c == 201 and j['row']['amount'] == 45.5, j); tx = j['row']['id']
c, j = add('transactions', {'kind': 'in', 'amount': 5000, 'category': 'راتب', 'note': 'راتب أكتوبر', 'date': today}); check('create income', c == 201, j)
c, j = add('transactions', {'kind': 'out', 'amount': -5, 'date': today}); check('negative amount rejected', c == 400, j)
c, j = upd('transactions', tx, {'amount': 50}); check('update expense', c == 200 and j['row']['amount'] == 50, j)
c, j = get('transactions', '?from=' + today + '&to=' + today); check('range query', c == 200 and len(j['rows']) == 2, j)
# habit logs
c, j = add('habit_logs', {'habit_id': ids['habithabits'], 'date': today, 'kind': 'done'}); check('habit check', c == 201, j); hl = j['row']['id']
c, j = add('habit_logs', {'habit_id': ids['habithabits'], 'date': today, 'kind': 'relapse', 'trigger': 'ملل', 'note': 'تجربة'}); check('relapse log', c == 201, j)
# metrics (water, mood, sleep, wird, focus)
for m, v in [('water', 6), ('mood', 4), ('energy', 3), ('sleep', 7.5), ('weight', 72), ('wird', 5), ('focus', 25), ('reading', 20)]:
    c, j = add('metrics', {'date': today, 'metric': m, 'value': v}); check('metric ' + m, c == 201 and j['row']['value'] == v, j)
c, j = get('metrics', '?metric=water&date=' + today); check('metric query', len(j['rows']) == 1, j)
# quran surahs from quran.com (cached)
r = S.get(B + '/api/quran/surahs', timeout=40).json(); check('surahs from quran.com: 114 / 6236 ayat', len(r.get('list', [])) == 114 and sum(s['ayat'] for s in r['list']) == 6236 and r['list'][66]['name'] == 'الملك', str(r)[:200])
c, j = add('hifz_progress', {'surah': 67, 'from_ayah': 1, 'to_ayah': 30, 'status': 'memorized', 'next_review': today, 'interval': 1, 'ease': 2.5, 'reps': 0}); check('hifz create', c == 201, j); hz = j['row']['id']
c, j = upd('hifz_progress', hz, {'status': 'weak', 'interval': 1, 'next_review': today, 'last_review': today, 'reps': 0, 'ease': 2.3}); check('hifz review update', c == 200 and j['row']['status'] == 'weak', j)
c, j = add('hifz_progress', {'surah': 'x', 'from_ayah': 1, 'to_ayah': 2}); check('hifz bad surah rejected', c == 400, j)
c, j = add('items', {'type': 'qmistake', 'section': 'quran', 'title': 'تشابه', 'data': {'surah': 67, 'ayah': 3, 'kind': 'تشابه/متشابهات', 'count': 1}}); check('mistake log', c == 201, j)
# halaqa
c, j = add('halaqa_logs', {'student_id': ids['studenthalaqa'], 'date': today, 'present': 'present', 'from_txt': 'النبأ ١', 'to_txt': 'النبأ ٢٠', 'grade': 9, 'note': 'ممتاز'}); check('halaqa attendance+recitation', c == 201, j)
# journal
c, j = add('journal', {'date': today, 'kind': 'day', 'title': 'يوم جميل', 'body': 'كتبت يومية للاختبار', 'rating': 8, 'mood': '4', 'gratitude': 'الصحة', 'lessons': 'الصبر'}); check('journal create', c == 201, j); jr = j['row']['id']
c, j = add('journal', {'date': today, 'kind': 'day', 'title': 'سرّي', 'body': 'نص سري جدا', 'secret': 1}); check('secret entry needs PIN first', c == 400 and j.get('error') == 'pin_needed', j)
c, j = add('journal', {'date': today, 'kind': 'letter', 'title': 'إلى نفسي', 'body': 'نص الرسالة المستقبلية', 'unlock_at': '2027-10-28'}); check('letter create', c == 201, j); lt = j['row']['id']
c, j = get('journal', '/' + lt); check('letter locked until date (body hidden by server)', j['row'].get('locked') == 1 and j['row']['body'] is None, j)
# settings + custom section
r = S.put(B + '/api/settings', json={'theme': 'dark', 'accent': 2, 'calPrimary': 'hijri', 'order': ['today', 'quran'], 'hidden': ['bucket'], 'lockMinutes': 5}, timeout=TO); check('settings save', r.status_code == 200, r.text)
r = S.get(B + '/api/settings', timeout=TO).json(); check('settings read', r['settings'].get('calPrimary') == 'hijri', r)
c, j = add('sections', {'key': 'xmovies1', 'name': 'الأفلام', 'icon': '🎬', 'fields': [{'k': 'f1', 'l': 'المخرج', 't': 'text'}]}); check('custom section create', c == 201, j); secid = j['row']['id']
c, j = add('items', {'type': 'entry', 'section': 'xmovies1', 'title': 'فيلم الرسالة', 'data': {'f1': 'مصطفى العقاد'}}); check('custom section item', c == 201, j)
# search across all sections
for q, tbl in [('الملك', 'items'), ('غداء', 'transactions'), ('يومية للاختبار', 'journal'), ('ملل', 'habit_logs'), ('النبأ', 'halaqa_logs'), ('العقاد', 'items'), ('المتنبي', 'items')]:
    r = S.get(B + '/api/search', params={'q': q}, timeout=TO).json(); check('search «' + q + '» finds ' + tbl, any(x['table'] == tbl for x in r['results']), r)
# export / import
ex = S.get(B + '/api/export', timeout=TO).json(); n_items = len(ex['tables']['items'])
check('export JSON has all tables', all(k in ex['tables'] for k in ['items', 'transactions', 'habit_logs', 'metrics', 'hifz_progress', 'journal', 'halaqa_logs', 'sections', 'settings', 'links']) and n_items >= 14, {k: len(v) for k, v in ex['tables'].items()})
check('export has no owner_id/password fields', 'owner_id' not in json.dumps(ex) and 'pass' not in ex['tables']['items'][0], '')
# delete a task, then import the backup -> it comes back
check('delete transaction', dele('transactions', tx) == 200)
check('delete item (cascades subtasks)', dele('items', ids['tasktasks']) == 200)
c, j = get('items', '/' + sub); check('subtask removed with parent', c == 404, j)
r = S.post(B + '/api/import', json=ex, timeout=60).json(); check('import JSON backup', r.get('ok') and r['imported']['items'] == n_items, r)
c, j = get('items', '/' + ids['tasktasks']); check('deleted task restored by import', c == 200, j)
c, j = get('transactions', '/' + tx); check('deleted transaction restored by import', c == 200, j)
# PIN lock
r = S.post(B + '/api/auth/pin', json={'password': 'wrong-pass', 'pin': '1234'}, timeout=TO); check('PIN set needs password', r.status_code == 401, r.text)
r = S.post(B + '/api/auth/pin', json={'password': PW, 'pin': '2468'}, timeout=TO); check('PIN set', r.status_code == 200, r.text)
c, j = add('journal', {'date': today, 'kind': 'day', 'title': 'سرّي', 'body': 'نص سري جدا', 'secret': 1}); check('secret entry create (pin fresh)', c == 201, j); sj = j['row']['id']
r = S.post(B + '/api/auth/lock', timeout=TO); check('lock now', r.status_code == 200)
r = S.get(B + '/api/t/items', timeout=TO); check('locked session -> 423 on data', r.status_code == 423, r.status_code)
r = S.post(B + '/api/auth/unlock', json={'pin': '0000'}, timeout=TO); check('wrong PIN -> 401', r.status_code == 401, r.text)
r = S.post(B + '/api/auth/unlock', json={'pin': '2468'}, timeout=TO); check('right PIN unlocks', r.status_code == 200, r.text)
r = S.get(B + '/api/t/items', timeout=TO); check('data visible after unlock', r.status_code == 200)
c, j = get('journal', '?kind=day'); check('secret entry visible while PIN fresh', any(x['id'] == sj for x in j['rows']), j)
r = S.get(B + '/api/search', params={'q': 'نص سري'}, timeout=TO).json(); check('search finds secret while PIN fresh', any(x['id'] == sj for x in r['results']), r)
# second session (no PIN fresh) cannot see the secret entry
S2 = requests.Session(); S2.headers.update({'x-h': '1'})
r = S2.post(B + '/api/auth/login', json={'username': U, 'password': PW}, timeout=TO); check('login second device', r.status_code == 200, r.text)
r = S2.get(B + '/api/t/journal?kind=day', timeout=TO); j = r.json(); check('secret hidden on session without PIN', r.status_code == 200 and not any(x['id'] == sj for x in j['rows']), j)
r = S2.get(B + '/api/t/journal/' + sj, timeout=TO); check('secret by id -> 423 pin_required', r.status_code == 423, r.text)
r = S2.get(B + '/api/search', params={'q': 'نص سري'}, timeout=TO).json(); check('search hides secret without PIN', not any(x['id'] == sj for x in r['results']), r)
ex2 = S2.get(B + '/api/export', timeout=TO).json(); check('export without PIN excludes secret', not any(x['id'] == sj for x in ex2['tables']['journal']) and ex2['includes_secret'] is False, '')
r = S2.post(B + '/api/auth/logout', timeout=TO); r = S2.get(B + '/api/t/items', timeout=TO); check('logout ends session', r.status_code == 401, r.status_code)
# login rate limit (different username so the owner is not locked out)
codes = []
for i in range(6):
    codes.append(requests.post(B + '/api/auth/login', json={'username': 'nobody_' + U, 'password': 'bad'}, headers={'x-h': '1'}, timeout=TO).status_code)
check('login rate-limited after 5 failures', codes[:5] == [401] * 5 and codes[5] == 429, codes)
# push: subscription with our own keys pointed at a request sink, then a reminder due now, then the scheduler
if SINK:
    priv = ec.generate_private_key(ec.SECP256R1()); pub = priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    auth = os.urandom(16); b64 = lambda b: base64.urlsafe_b64encode(b).decode().rstrip('=')
    LOCAL = B.startswith('http://localhost')
    endpoint = ('https://push.test/' + os.urandom(4).hex()) if LOCAL else 'https://webhook.site/' + SINK
    r = S.post(B + '/api/push/subscribe', json={'sub': {'endpoint': endpoint, 'keys': {'p256dh': b64(pub), 'auth': b64(auth)}}}, timeout=TO); check('push subscribe', r.status_code == 200, r.text)
    key = S.get(B + '/api/push/key', timeout=TO).json()['key']; check('VAPID public key served', len(base64.urlsafe_b64decode(key + '==')) == 65, key)
    c, j = add('items', {'type': 'event', 'section': 'calendar', 'title': 'تذكير اختبار الإشعار', 'start_at': today + 'T23:59', 'remind_at': int(time.time() * 1000) - 2000}); check('event with reminder due now', c == 201, j); evid = j['row']['id']
    t = requests.get(B + '/api/ops/tick', headers={'x-tick-token': TICK}, timeout=60).json(); print('tick', json.dumps(t, ensure_ascii=False)[:400])
    sent = [d for d in t.get('detail', []) if d['id'] == evid]
    check('scheduler fired the due reminder', bool(sent) and any(o['status'] in (200, 201) for o in sent[0]['out']), t)
    t2 = requests.get(B + '/api/ops/tick', headers={'x-tick-token': TICK}, timeout=60).json(); check('reminder not sent twice', not any(d['id'] == evid for d in t2.get('detail', [])), t2)
    r = requests.get(B + '/api/ops/tick', headers={'x-tick-token': 'wrong'}, timeout=TO); check('tick needs token', r.status_code == 401, r.status_code)
    time.sleep(3)
    got = None
    def decrypt(raw):
        salt, rs, idlen = raw[:16], raw[16:20], raw[20]; aspub = raw[21:21 + idlen]; ct = raw[21 + idlen:]
        shared = priv.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), aspub))
        ikm = HKDF(hashes.SHA256(), 32, auth, b'WebPush: info\x00' + pub + aspub).derive(shared)
        cek = HKDF(hashes.SHA256(), 16, salt, b'Content-Encoding: aes128gcm\x00').derive(ikm); nonce = HKDF(hashes.SHA256(), 12, salt, b'Content-Encoding: nonce\x00').derive(ikm)
        pt = AESGCM(cek).decrypt(nonce, ct, None); return json.loads(pt[:pt.rindex(b'\x02')].decode())
    if LOCAL:
        for q in requests.get(B + '/__push', timeout=TO).json():
            if q['url'] == endpoint:
                got = decrypt(base64.b64decode(q['body'])); got['_auth'] = q['headers'].get('Authorization', '')[:12]
        check('push payload decrypts (RFC 8291 aes128gcm) with VAPID auth header', bool(got) and 'تذكير اختبار الإشعار' in got.get('body', '') and got['_auth'].startswith('vapid t='), got)
    else:
        reqs = requests.get('https://webhook.site/token/' + SINK + '/requests?sorting=newest', headers={'accept': 'application/json'}, timeout=TO).json()['data']
        hit = None
        for q in reqs:
            hd = {k.lower(): (v[0] if isinstance(v, list) else v) for k, v in q['headers'].items()}
            if hd.get('content-encoding') == 'aes128gcm': hit = hd; break
        got = hit and {k: hit.get(k) for k in ['content-encoding', 'ttl', 'urgency', 'content-length']}
        check('push request reached the live subscription endpoint (aes128gcm body, VAPID JWT, TTL)', bool(hit) and hit.get('authorization', '').startswith('vapid t=') and int(hit.get('content-length', '0')) > 100, [q.get('headers') for q in reqs[:2]])
    print('decrypted push payload:', json.dumps(got, ensure_ascii=False))
# self-wipe: wrong password refused, then account deleted
r = S.post(B + '/api/wipe', json={'password': 'nope', 'confirm': 'احذف'}, timeout=TO); check('wipe needs password', r.status_code == 401)
r = S.post(B + '/api/wipe', json={'password': PW, 'confirm': 'احذف'}, timeout=TO); check('wipe all my data', r.status_code == 200, r.text)
c, j = get('items'); check('no items after wipe', c == 200 and len(j['rows']) == 0, j)
r = S.post(B + '/api/wipe', json={'password': PW, 'confirm': 'احذف', 'account': True}, timeout=TO); check('delete account', r.status_code == 200 and r.json().get('account_deleted'), r.text)
print('\nRESULT %d passed, %d failed' % (len(OK), len(FAIL)))
if FAIL: print('FAILED:', FAIL)
sys.exit(1 if FAIL else 0)
