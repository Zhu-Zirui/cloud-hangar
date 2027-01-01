#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
dev/guess_photos.py — 看图猜机题图采集工具(P16)

题图取自维基共享资源(Wikimedia Commons):飞友上传、开放授权(CC BY / CC BY-SA 等),
按机型分类精确到型号,作者与授权条款随文件一并记录,页面出题时署名。

子命令:
  probe                     逐机型探查分类名、直属文件数与检索命中数
  collect <id> [--livery]   取某机型候选 → 排序 → 下载预览 → 生成联系表(选图用)
  export <id>=<序号,序号…>  把挑中的图转成 WebP,写入题库清单
  index                     重建 data/guess.json

用法示例:
  python dev/guess_photos.py probe
  python dev/guess_photos.py collect b738
  python dev/guess_photos.py export b738=1,3,7,9
需要 Pillow。原图只下载缩略图(不落 4000px 原件)。
缓存放仓库上一级的 _cache/ch-photos(不放系统临时目录:那里会被系统清理,采好的候选会整批丢掉)。
"""
import argparse
import html
import io
import json
import os
import re
import sys
import tempfile
import time
import urllib.parse
import urllib.request

from PIL import Image, ImageDraw, ImageFont

API = 'https://commons.wikimedia.org/w/api.php'
UA = 'AeroAtlas-photo-collector/1.0 (non-commercial hobby project; github Zhu-Zirui/cloud-hangar)'
REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
RAW = os.path.join(os.path.dirname(REPO), '_cache', 'ch-photos')

# id → 候选分类名(逐个试,取第一个存在的);第二个起为备选写法
CATS = {
    'b738': ['Boeing 737-800'],
    'b39e': ['Boeing 737-900ER', 'Boeing 737-900'],
    'a20n': ['Airbus A320neo'],
    'a21n': ['Airbus A321neo'],
    'a320': ['Airbus A320'],
    'a319': ['Airbus A319'],
    'a318': ['Airbus A318'],
    'a321': ['Airbus A321'],
    'a332': ['Airbus A330-200'],
    'a333': ['Airbus A330-300'],
    'a359': ['Airbus A350-900'],
    'a388': ['Airbus A380-800', 'Airbus A380'],
    'a343': ['Airbus A340-300'],
    'a346': ['Airbus A340-600'],
    'a306': ['Airbus A300B4-600R', 'Airbus A300B4-600'],
    'a310': ['Airbus A310'],
    'a221': ['Airbus A220-100'],
    'a223': ['Airbus A220-300'],
    'b744': ['Boeing 747-400'],
    'b748': ['Boeing 747-8'],
    'b752': ['Boeing 757-200'],
    'b753': ['Boeing 757-300'],
    'b763': ['Boeing 767-300', 'Boeing 767-300ER'],
    'b764': ['Boeing 767-400ER', 'Boeing 767-400'],
    'b77w': ['Boeing 777-300ER', 'Boeing 777-300'],
    'b788': ['Boeing 787-8'],
    'b789': ['Boeing 787-9'],
    'b712': ['Boeing 717'],
    'b722': ['Boeing 727-200'],
    'e145': ['Embraer ERJ 145', 'Embraer ERJ-145'],
    'e170': ['Embraer 170', 'Embraer E-170'],
    'e175': ['Embraer 175'],
    'e190': ['Embraer 190'],
    'at42': ['ATR 42'],
    'at72': ['ATR 72'],
    'dh8d': ['De Havilland Canada DHC-8-400', 'Bombardier Dash 8 Q400'],
    'dc10': ['McDonnell Douglas DC-10'],
    'md11': ['McDonnell Douglas MD-11'],
    't134': ['Tupolev Tu-134'],
    't154': ['Tupolev Tu-154'],
    'a24r': ['Antonov An-24'],
    'f100': ['Fokker 100', 'Fokker F100'],
    'conc': ['Aérospatiale-BAC Concorde', 'BAC-Aérospatiale Concorde', 'Concorde'],
}

# 分类树里套着的相近型号:文件的任一分类名命中即剔除(比如 Airbus A321 下面套着 A321neo 各航司子类)
CAT_EXCL = {
    'a320': r'neo|max', 'a319': r'neo', 'a318': r'neo', 'a321': r'neo', 'a21n': r'a319neo|a320neo',
    'b738': r'max|737-7|737-900|737-9|bcf|bdsf|-800b7',
    'a332': r'neo|200f', 'a333': r'neo', 'a359': r'a350-1000|a350-10', 'a388': r'a380f|plus|a380-?9',
    'a343': r'a340-500|a340-600', 'a346': r'a340-300|a340-500',
    'a221': r'a220-300|bcs3|cseries 300', 'a223': r'a220-100|bcs1|cseries 100',
    'b744': r'747-8|747-100|747-200|747-300|747sp|dreamlifter|large cargo|-400f\b|400er|-400d|-400m\b|400bcf|bdsf',
    'b752': r'757-300|-200pf|-200f\b|\brf\b|freighter', 'b763': r'767-400|bcf|bdsf|-300f|freighter',
    'b788': r'787-9|787-10', 'b789': r'787-10|787-8',
    'e170': r'e-?175|e-?190|e-?195', 'e175': r'e-?190|e-?195|e-?170', 'e190': r'e-?195|e-?175|e-?170|190-?300|190-?e2|e190-e2',
    'e145': r'erj-?140|erj-?135|xr|legacy',
    'at42': r'atr-?72|atr-?52', 'at72': r'atr-?42|atr-?52',
    'dh8d': r'dash 8-100|dash 8-200|dash 8-300|dhc-8-100|dhc-8-200|dhc-8-300|q200|q300',
    'a306': r'beluga|600st|a300b4-(?:100|200)|a300b[12]\b|-600f|a300c4', 'dc10': r'kc-?10', 'a24r': r'an-?26|an-?30|an-?32',
    'f100': r'f-?28|fokker 70|f70', 'b722': r'727-100|c-?22',
}

# 检索时排除:座舱 / 细节特写 / 示意图 / 模型 / 事故 / 纪念品(只看标题)
EXCLUDE_INTITLE = (
    'cockpit cabin interior seat seats safety diagram drawing logo map model wreck crash accident '
    'menu stamp poster girt bay gear door window galley lavatory first business economy class '
    'boarding ticket manual book scale lego toy simulator screenshot chart table stamp pin badge '
    'engine nacelle winglet tail fin nose wheel tyre tire registration fuselage painting art print'
).split()

LIVERY_WORDS = [
    'Hello Kitty', 'Kung Fu Panda', 'R2-D2', 'Star Wars', 'BB-8', 'Pikachu', 'Pokémon', 'Pokemon', 'Disney',
    'Frozen', 'Shamu', 'Salmon', 'Hobbit', 'Smaug', 'Orange Pride', 'Fanhansa', 'United for Wildlife',
    'Retro', 'Star Alliance', 'Oneworld', 'SkyTeam', 'Panda', 'Expo', 'Olympic', 'Anniversary',
]
QI_CATS = ('Category:Quality images', 'Category:Featured pictures on Wikimedia Commons')

PREVIEW_W = 960          # 联系表预览图宽度
SHEET_COLS, SHEET_ROWS = 6, 4
SHEET_TW, SHEET_TH = 300, 200

# ---------------------------------------------------------------- 接口
API_GAP = 2.2   # 两次接口调用之间的间隔(秒):维基接口对匿名连续调用限流很严,被拒(429)要等上一分钟

def api(params, tries=8):
    params = dict(params, format='json', formatversion='2')
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(API + '?' + urllib.parse.urlencode(params), headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = json.loads(r.read().decode('utf-8'))
            err = (data.get('error') or {}).get('code', '')
            if 'busy' in err or err in ('ratelimited', 'maxlag'):   # 检索后端忙:HTTP 仍是 200,只在结果里带 error,不重试就会被当成 0 命中
                print('  接口忙(%s),%d 秒后重试(%d/%d)' % (err, 15 + 10 * i, i + 1, tries), flush=True); time.sleep(15 + 10 * i); last = RuntimeError('接口报错:' + err); continue
            if err:
                raise RuntimeError('接口报错:' + err)
            time.sleep(API_GAP)
            return data
        except urllib.error.HTTPError as e:
            last = e
            wait = int(e.headers.get('Retry-After') or 0) if e.code == 429 else 0
            print('  接口 %s,%d 秒后重试(%d/%d)' % (e.code, max(wait, 25) + 10 * i, i + 1, tries), flush=True)
            time.sleep(max(wait, 25) + 10 * i)
        except RuntimeError:
            raise
        except Exception as e:  # 偶发超时 / 连接被重置:退避后重试
            last = e
            print('  接口连不上(%s),%d 秒后重试(%d/%d)' % (e, 5 + 5 * i, i + 1, tries), flush=True)
            time.sleep(5 + 5 * i)
    raise last

def fetch(url, tries=5):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=40) as r:
                blob = r.read()
            time.sleep(0.12)
            return blob
        except urllib.error.HTTPError as e:  # 缩略图服务器同样限流:按它给的时间等
            last = e
            if e.code < 500 and e.code != 429:
                raise  # 400 / 403 / 404 是明确的回绝(档位不对、文件没了),重试没有意义
            wait = int(e.headers.get('Retry-After') or 0) if e.code == 429 else 0
            time.sleep(max(wait, 8) + 4 * i)
        except Exception as e:
            last = e
            time.sleep(1.5 + i)
    raise last

def dump_json(path, obj, indent=2):
    """先写临时文件再替换:中途被杀也不会留下半截 JSON"""
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=indent)
    os.replace(tmp, path)

def search_files(query, limit=200):
    """fulltext 检索文件,返回 [{title, index}]"""
    out, offset = [], 0
    while len(out) < limit:
        d = api({'action': 'query', 'list': 'search', 'srsearch': query, 'srnamespace': 6,
                 'srlimit': min(50, limit - len(out)), 'sroffset': offset})
        hits = d.get('query', {}).get('search', [])
        out += hits
        offset = d.get('continue', {}).get('sroffset')
        if not hits or offset is None:
            break
    return out

def file_info(titles, thumb_w=PREVIEW_W, usage=True):
    """
    批量取文件信息:缩略图 / 原始尺寸 / 授权 / 作者 / 分类 / 描述页。
    多标题查询时分类与维基使用数是分批返回的(接口给 continue 游标),不跟着翻页的话后面的文件分类全是空的。
    usage=False 不查维基使用数(只为补分类 / 描述时少一半翻页,少挨限流)。
    """
    out, pages, cont = [], {}, {}
    base = {'action': 'query', 'titles': '|'.join(titles), 'prop': 'imageinfo|categories',
            'iiprop': 'url|size|mime|extmetadata', 'iiurlwidth': thumb_w,
            'iiextmetadatafilter': 'LicenseShortName|Artist|ImageDescription', 'clshow': '!hidden'}
    if usage:
        base['prop'] += '|globalusage'
        base['gulimit'] = 500
    while True:
        d = api(dict(base, **cont))
        for p in d.get('query', {}).get('pages', []):
            q = pages.setdefault(p['title'], {'title': p['title'], 'cats': [], 'usage': 0, 'ii': None})
            q['cats'] += [c['title'] for c in p.get('categories', [])]
            q['usage'] += len(p.get('globalusage', []))
            q['ii'] = q['ii'] or (p.get('imageinfo') or [None])[0]
        cont = d.get('continue') or {}
        cont = {k: v for k, v in cont.items() if k in ('continue', 'clcontinue', 'gucontinue')}
        if not cont:
            break
    for p in pages.values():
        ii = p['ii']
        if not ii:
            continue
        md = ii.get('extmetadata', {})
        out.append({
            'title': p['title'], 'thumb': ii.get('thumburl'), 'w': ii.get('width'), 'h': ii.get('height'),
            'mime': ii.get('mime'), 'page': ii.get('descriptionurl'),
            'license': md.get('LicenseShortName', {}).get('value', ''),
            'artist': strip_tags(md.get('Artist', {}).get('value', '')),
            'desc': strip_tags(md.get('ImageDescription', {}).get('value', '')),
            'cats': p['cats'],
            'usage': p['usage'],
        })
    return out

def strip_tags(s):
    s = re.sub(r'<[^>]+>', ' ', s or '')
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()


def resolve_cat(tid):
    """返回该机型第一个存在的分类名;都不存在返回 None(按标题对号,接口返回的页面顺序不保证与请求一致)"""
    d = api({'action': 'query', 'titles': '|'.join('Category:' + c for c in CATS[tid]), 'prop': 'categoryinfo'})
    found = {p['title'][9:] for p in d.get('query', {}).get('pages', []) if not p.get('missing')}
    return next((c for c in CATS[tid] if c in found), None)


def search_query(cat, livery=False):
    q = 'deepcat:"%s" filetype:bitmap' % cat
    q += ''.join(' -intitle:' + w for w in EXCLUDE_INTITLE)
    if livery:
        q += ' (' + ' OR '.join('"%s"' % w for w in LIVERY_WORDS) + ')'
    return q


def wanted(info):
    """尺寸 / 比例 / 标题三道筛"""
    t = info['title'].lower()
    if info['mime'] != 'image/jpeg' or not info['thumb']:
        return False
    w, h = info['w'] or 0, info['h'] or 0
    if min(w, h) < 900 or not (0.45 <= w / h <= 2.6):
        return False
    if re.search(r'\.(png|gif|tif|svg)$', t):
        return False
    # 截图 / 屏幕翻拍 / 拼图
    if re.search(r'screenshot|flight simulator|fsx|x-plane|infinite flight|collage|montage|black and white|sw\b|monochrome', t):
        return False
    return True


def rank_key(info):
    qi = 1 if any(c in info['cats'] for c in QI_CATS) else 0
    return (qi, info['usage'], min(info['w'] or 0, 4000))


def texts_of(info):
    """一个文件里能说明机型的全部文字:标题 + 分类 + 文件描述(分类常只写家族名,描述里才有客户代码)"""
    return [info['title']] + info['cats'] + [info.get('desc') or '']


def near_variant(tid, info):
    """标题或文件的分类名里出现相近型号(A321neo / 737 MAX / 货机型等)即不要"""
    pat = CAT_EXCL.get(tid)
    return bool(pat) and any(re.search(pat, t, re.I) for t in texts_of(info))


# 机型标识:同时覆盖型号写法与真实客户代码(737-866 / A350-941 / A320-271N / A330-243 …)。
# 用途一:标题 / 分类里认准自家型号;用途二:分类链核实的命中条件。
TYPE_PAT = {
    'b712': r'717-?2\d\d|boeing 717|b712',
    'b722': r'727-?2\d\d|727-?200|b722',
    'b738': r'737-?8[0-9a-z]{2}|737-?800|b738',
    'b39e': r'737-?9[0-9a-z]{2}|737-?900|b739',
    'b744': r'747-?4[0-9a-z]{2}|747-?400|b744',
    'b748': r'747-?8[0-9a-z]{2}|747-?8(?!\d)|b748',
    'b752': r'757-?2[0-9a-z]{2}|757-?200|b752',
    'b753': r'757-?3[0-9a-z]{2}|757-?300|b753',
    'b763': r'767-?3[0-9a-z]{2}|767-?300|b763',
    'b764': r'767-?4[0-9a-z]{2}|767-?400|b764',
    'b77w': r'777-?3[0-9a-z]{2}|777-?300|b77w',
    'b788': r'787-?8(?!\d)|b788',
    'b789': r'787-?9(?!\d)|b789',
    'a221': r'a220-?100|bcs1|bd-?500-?1a10',
    'a223': r'a220-?300|bcs3|bd-?500-?1a11',
    'a306': r'a300b4-?6\d\d|a300-?600|a306',
    'a310': r'a310-?\d\d\d|a310',
    'a318': r'a318-?1\d\d|a318',
    'a319': r'a319-?1\d\d(?![dnx])|a319(?! ?neo)|a319',
    'a320': r'a320-?2\d\d(?![dnx])|a320(?! ?neo)|a320',
    'a321': r'a321-?2\d\d(?![dnx])|a321(?! ?neo)|a321',
    'a20n': r'a320-?2[57]1n|a320 ?neo',
    'a21n': r'a321-?2[57]1n|a321-?253nx|a321 ?neo',
    'a332': r'a330-?2\d\d|a330-?200|a332',
    'a333': r'a330-?3\d\d|a330-?300|a333',
    'a343': r'a340-?3\d\d|a340-?300|a343',
    'a346': r'a340-?6\d\d|a340-?600|a346',
    'a359': r'a350-?9\d\d|a350-?900|a359',
    'a388': r'a380-?8\d\d|a380|a388',
    'e145': r'erj[- ]?145|e-?145|embraer 145|emb-?145',
    'e170': r'embraer 170|e-?170|erj[- ]?170',
    'e175': r'embraer 175|e-?175|erj[- ]?175',
    'e190': r'embraer 190|e-?190|erj[- ]?190',
    'at42': r'atr[- ]?42|at42',
    'at72': r'atr[- ]?72|at72',
    'dh8d': r'dhc-?8-?40\d|dash[- ]?8[- ]?q?400|q400',
    'dc10': r'dc-?10', 'md11': r'md-?11', 't134': r'tu-?134', 't154': r'tu-?154', 'a24r': r'an-?24',
    'f100': r'fokker ?100|f-?100', 'conc': r'concorde',
}
OTHER_TOKENS = [
    r'(?<![\w-])7(17|27|37|47|57|67|77|87)(?!\d)',
    r'(?<![a-z])a(220|300|310|318|319|320|321|330|340|350|380)(?!\d)',
    r'a3\d\d-?\d{3}', r'a32[01] ?neo', r'a32[01]-?2[57]1n', r'a350-?10\d\d|a350-?1000',
    r'737[- ]?max', r'747-?8(?!\d)', r'757-?300', r'767-?400', r'787-?10', r'777-?200',
    r'erj', r'(?<![a-z])e-?1[4-9]\d(?!\d)', r'(?<![a-z])embraer', r'(?<![a-z])atr', r'dash', r'dhc',
    r'an-?\d\d', r'tu-?\d\d', r'dc-?10', r'md-?\d\d', r'fokker', r'concorde',
    r'(?<![a-z])b7[0-9]{2}(?!\d)', r'(?<![a-z])b78[0-9](?!\d)',
]

# 自家家族的标识:别款判定时命中自家家族名(分类里常只写"Boeing 737""Airbus A300")不算别款,只是型号不够具体,交给分类链 / 文件描述去认
FAMILY_PAT = {
    'b712': r'717', 'b722': r'727', 'b738': r'737', 'b39e': r'737', 'b744': r'747', 'b748': r'747', 'b752': r'757', 'b753': r'757',
    'b763': r'767', 'b764': r'767', 'b77w': r'777', 'b788': r'787', 'b789': r'787',
    'a221': r'a220', 'a223': r'a220', 'a306': r'a300', 'a310': r'a310', 'a318': r'a318', 'a319': r'a319',
    'a320': r'a320', 'a20n': r'a320', 'a321': r'a321', 'a21n': r'a321', 'a332': r'a330', 'a333': r'a330',
    'a343': r'a340', 'a346': r'a340', 'a359': r'a350', 'a388': r'a380',
    'e145': r'erj|embraer|e-?1[4-9]\d', 'e170': r'erj|embraer|e-?1[4-9]\d', 'e175': r'erj|embraer|e-?1[4-9]\d', 'e190': r'erj|embraer|e-?1[4-9]\d',
    'at42': r'atr', 'at72': r'atr', 'dh8d': r'dash|dhc', 'dc10': r'dc-?10', 'md11': r'md-?\d\d', 't134': r'tu-?\d\d', 't154': r'tu-?\d\d',
    'a24r': r'an-?\d\d', 'f100': r'fokker', 'conc': r'concorde',
}


def wrong_type(tid, info):
    """
    整文件维度判定:标题或任一分类 / 描述里认准自家型号(含客户代码)→ 不是别款;
    否则只要出现别款机型的标识 → 混进来的别款。命中自家家族名的标识不算别款。
    注意不能逐段文本各判各的:合法照片的分类里常常只写家族名(「埃及航空的波音 737」)。
    """
    own = re.compile(TYPE_PAT[tid], re.I)
    fam = re.compile(FAMILY_PAT.get(tid, r'(?!x)x'), re.I)
    texts = texts_of(info)
    if any(own.search(t) for t in texts):
        return False
    for t in texts:
        for p in OTHER_TOKENS:
            m = re.search(p, t, re.I)
            if m and not fam.search(m.group(0)):
                return True
    return False


PARENTS_FILE = os.path.join(RAW, 'parents.json')   # 分类 → 上一级,落盘缓存:接口限流严,能不重查就不重查
_parents_cache = json.load(open(PARENTS_FILE, encoding='utf-8')) if os.path.exists(PARENTS_FILE) else {}


def parents_of(cats):
    """一批分类各自的上一级分类(接口每次最多 50 个标题)"""
    need = [c for c in cats if c not in _parents_cache]
    for i in range(0, len(need), 50):
        d = api({'action': 'query', 'titles': '|'.join(need[i:i + 50]), 'prop': 'categories', 'clshow': '!hidden', 'cllimit': 500})
        for p in d.get('query', {}).get('pages', []):
            _parents_cache[p['title']] = [c['title'] for c in p.get('categories', [])]
        for c in need[i:i + 50]:
            _parents_cache.setdefault(c, [])
        os.makedirs(RAW, exist_ok=True)
        dump_json(PARENTS_FILE, _parents_cache, indent=None)
    return {c: _parents_cache.get(c, []) for c in cats}


def verify_chain(tid, info):
    """
    题图的机型核实,三道:
      1. 标题或直属分类里出现相近型号(A321neo / 737 MAX / 货机型 …)→ 不要;
      2. 标题或分类里是别款机型 → 不要;
      3. 标题里写明自家型号(含客户代码)→ 通过;否则文件的分类 → 上一级 → 上两级里必须出现机型分类名。
    按分类检索并不严格,这道核实不能省。网络不通时只有第 3 道的"分类链"做不了。
    @returns (是否通过, 命中的分类或原因)
    """
    own = re.compile(TYPE_PAT[tid], re.I)
    texts = texts_of(info)
    if near_variant(tid, info):
        bad = next(t for t in texts if re.search(CAT_EXCL[tid], t, re.I))
        return False, '相近型号:' + (bad[9:] if bad.startswith('Category:') else '(标题)')
    if wrong_type(tid, info):
        return False, '标题 / 分类里是别款'
    hit = next((t for t in texts if own.search(t)), None)
    if hit:
        return True, '标题含型号' if hit == info['title'] else ('文件描述含型号' if hit == texts[-1] else hit[9:])
    lvl1 = info['cats']
    lvl2 = [c for v in parents_of(lvl1).values() for c in v]
    lvl3 = [c for v in parents_of(lvl2).values() for c in v]
    hit = next((c for c in lvl2 + lvl3 if own.search(c)), None)
    return (True, hit[9:]) if hit else (False, '不在分类树内')


def cmd_verify(args):
    """复核已导出的题图:逐张取分类链核实。默认只报告;加 --apply 才把不通过的从清单删除并删文件"""
    data_path = os.path.join(REPO, 'data', 'guess.json')
    data = json.load(open(data_path, encoding='utf-8'))
    photos = data['photos']
    infos = {}
    for i in range(0, len(photos), 50):
        titles = [urllib.parse.unquote(p['page'].rsplit('/wiki/', 1)[-1]).replace('_', ' ') for p in photos[i:i + 50]]
        for x in file_info(titles, thumb_w=200):
            infos[x['page']] = x
    keep, dropped = [], []
    for p in photos:
        x = infos.get(p['page'])
        ok, why = verify_chain(p['id'], x) if x else (False, '取不到文件信息')
        print('%-5s %-16s %s %s' % (p['id'], p['file'].rsplit('/', 1)[-1], '通过' if ok else '剔除', why))
        (keep if ok else dropped).append(p)
    if args.apply:
        for p in dropped:
            try: os.remove(os.path.join(REPO, p['file']))
            except OSError: pass
        data['photos'] = keep
        dump_json(data_path, data)
    print('复核 %d 张:通过 %d,剔除 %d(%s)' % (len(photos), len(keep), len(dropped), '已应用' if args.apply else '仅报告,未改动'))


def raw_dir(*parts):
    p = os.path.join(RAW, *parts)
    os.makedirs(p, exist_ok=True)
    return p


# ---------------------------------------------------------------- 子命令
def cmd_probe(args):
    ids = args.ids or list(CATS)
    for tid in ids:
        try:
            cat = resolve_cat(tid)
            if not cat:
                print('%-5s 无分类(候选均不存在):%s' % (tid, CATS[tid]))
                continue
            d = api({'action': 'query', 'titles': 'Category:' + cat, 'prop': 'categoryinfo'})
            ci = d['query']['pages'][0].get('categoryinfo', {})
            t0 = time.time()
            s = api({'action': 'query', 'list': 'search', 'srsearch': search_query(cat), 'srnamespace': 6, 'srlimit': 10})
            n = s.get('query', {}).get('searchinfo', {}).get('totalhits', 0)
            print('%-5s %-34s 直属文件 %5s 子类 %4s | 检索命中 %6s (%.1fs)' % (
                tid, cat, ci.get('files', 0), ci.get('subcats', 0), n, time.time() - t0))
        except Exception as e:
            print('%-5s 失败 %r' % (tid, e))
        time.sleep(0.4)


def cmd_collect(args):
    """ids 可以写 all(全部机型)。--resume:已采够的机型跳过;单个机型失败不影响后面的,结尾列出失败的"""
    ids = list(CATS) if args.ids == ['all'] else args.ids
    failed = []
    for tid in ids:
        tag = tid + ('-livery' if args.livery else '')
        if args.resume and os.path.exists(os.path.join(raw_dir(tag), 'meta.json')):
            done = json.load(open(os.path.join(raw_dir(tag), 'meta.json'), encoding='utf-8'))
            if len(done) >= max(6, args.keep // 2):
                print('%-12s 已有 %d 张,跳过' % (tag, len(done)), flush=True)
                continue
        try:
            collect_one(tid, args)
        except Exception as e:
            print('%-12s 失败 %r' % (tag, e), flush=True)
            failed.append(tid)
        time.sleep(1)
    if failed:
        print('失败的机型(重跑一遍即可续采):', ' '.join(failed), flush=True)


def collect_one(tid, args):
    tag = tid + ('-livery' if args.livery else '')
    cat = resolve_cat(tid)
    if not cat:
        print('%-5s 无分类' % tid, flush=True)
        return
    hits = search_files(search_query(cat, args.livery), args.limit)
    infos = []
    for i in range(0, len(hits), 50):
        infos += [x for x in file_info([h['title'] for h in hits[i:i + 50]]) if wanted(x) and not near_variant(tid, x) and not wrong_type(tid, x)]
        time.sleep(0.3)
    infos.sort(key=rank_key, reverse=True)
    infos = infos[:args.keep]
    d = raw_dir(tag)
    meta_path = os.path.join(d, 'meta.json')
    meta = json.load(open(meta_path, encoding='utf-8')) if args.add and os.path.exists(meta_path) else []
    have = {m['title'] for m in meta}
    for info in infos:
        if info['title'] in have:
            continue
        try:
            blob = fetch(info['thumb'])
            im = Image.open(io.BytesIO(blob))
            im.load()
            if im.width < 700:
                continue
            idx = len(meta) + 1
            im.convert('RGB').save(os.path.join(d, '%03d.jpg' % idx), quality=88)
            meta.append(dict(info, idx=idx))
        except Exception as e:
            print('  下载失败', info['title'][:50], repr(e)[:80], flush=True)
    json.dump(meta, open(meta_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    make_sheet(tag)
    print('%-12s 命中 %d → 合格 %d → 联系表 %d 张: %s' % (tag, len(hits), len(infos), len(meta), os.path.join(d, 'sheet')), flush=True)


def make_sheet(tag):
    """联系表:每格一张预览 + 序号 / 维基使用数 / 原始尺寸 / 原始文件名(核对机型与彩绘用)"""
    d = raw_dir(tag)
    meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
    font = ImageFont.truetype('msyh.ttc', 13) if os.path.exists('C:/Windows/Fonts/msyh.ttc') else ImageFont.load_default()
    per = SHEET_COLS * SHEET_ROWS
    for s, start in enumerate(range(0, len(meta), per), 1):
        sheet = Image.new('RGB', (SHEET_COLS * SHEET_TW, SHEET_ROWS * (SHEET_TH + 18)), (20, 20, 20))
        dr = ImageDraw.Draw(sheet)
        for k, m in enumerate(meta[start:start + per]):
            x, y = (k % SHEET_COLS) * SHEET_TW, (k // SHEET_COLS) * (SHEET_TH + 18)
            try:
                im = Image.open(os.path.join(d, '%03d.jpg' % m['idx'])).convert('RGB')
                im.thumbnail((SHEET_TW - 4, SHEET_TH - 4))
                sheet.paste(im, (x + 2, y + 2))
            except Exception:
                pass
            flag = '★' if any(c in m['cats'] for c in QI_CATS) else ''
            name = re.sub(r'\.[a-z]{3,4}$', '', m['title'][5:], flags=re.I)[:44]
            dr.text((x + 4, y + SHEET_TH + 1), '#%d %s %s' % (m['idx'], flag, name), fill=(255, 255, 255), font=font)
        sheet.save(os.path.join(d, 'sheet%d.jpg' % s), quality=82)


def cmd_resheet(args):
    """已采集的机型:按新规则剔除混进来的别款,并重出联系表(序号保持不变)"""
    for tag in args.tags:
        tid = tag.replace('-livery', '')
        d = raw_dir(tag)
        meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
        keep = [m for m in meta if not (near_variant(tid, m) or wrong_type(tid, m))]
        for m in meta:
            if m not in keep:
                print('  剔除 #%d %s' % (m['idx'], m['title'][5:80]))
        json.dump(keep, open(os.path.join(d, 'meta.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        make_sheet(tag)
        print('%-8s 剩余 %d 张' % (tag, len(keep)))


BIG_SIDE = 1280          # 成品长边像素
# 维基共享资源的缩略图服务器只放行这些档位的宽度(20 / 40 / 60 / 120 太小不列),其余宽度直接取会以 400 回绝:
# "Use thumbnail sizes listed on https://w.wiki/GHai"(→ mediawiki.org/wiki/Common_thumbnail_sizes)
THUMB_STEPS = (250, 330, 500, 960, 1280, 1920, 3840)


def original_url(url):
    """由缩略图地址推出原图地址:/wikipedia/commons/thumb/a/ab/X.jpg/960px-X.jpg → /wikipedia/commons/a/ab/X.jpg"""
    return re.sub(r'/thumb/([^/]+)/([^/]+)/([^/]+)/[^/]+$', r'/\1/\2/\3', url)


def big_thumb(info):
    """
    成品大图地址:长边尽量到 1280px,但宽度只能取 THUMB_STEPS 里的档位。横图从 1280 起挑不超过原图宽度的
    最小档位;竖图按"高度到 1280 所需的宽度"挑档位;原图不足 960 宽 → 直接取原图(档位图只会更糊,原图本来就不大)。
    """
    url = info['thumb'] or ''
    w, h = info['w'] or 0, info['h'] or 0
    if w < THUMB_STEPS[3]:
        return original_url(url)
    need = BIG_SIDE if w >= h else BIG_SIDE * w / max(h, 1)
    step = next((s for s in THUMB_STEPS if s >= need and s <= w), None) or max(s for s in THUMB_STEPS if s <= w)
    return re.sub(r'/(\d+)px-(?=[^/]+$)', '/%dpx-' % step, url)


def cmd_export(args):
    """把挑中的图转成 WebP,写入 data/guess.json。写法 id=序号,序号:彩绘名…(b738=3,7:功夫熊猫)"""
    data_path = os.path.join(REPO, 'data', 'guess.json')
    data = json.load(open(data_path, encoding='utf-8'))
    have = {p['page'] for p in data['photos']}
    out_dir = os.path.join(REPO, 'assets', 'guess')
    os.makedirs(out_dir, exist_ok=True)
    added = 0
    total = 0
    for spec in expand_picks(args.picks):
        tid, picks = spec.split('=')
        base = tid.replace('-livery', '')
        d = raw_dir(tid)
        meta = {m['idx']: m for m in json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))}
        # 分类没翻页取全或还没取文件描述的:补取一次,核实才有依据(分类常只写家族名,描述里才有客户代码)
        lack = [meta[int(it.partition(':')[0])] for it in picks.split(',') if it.strip() and not meta[int(it.partition(':')[0])].get('desc')]
        for i in range(0, len(lack), 50):
            fresh = {x['title']: x for x in file_info([m['title'] for m in lack[i:i + 50]], thumb_w=PREVIEW_W, usage=False)}
            for m in lack[i:i + 50]:
                if m['title'] in fresh:
                    m['cats'] = fresh[m['title']]['cats']
                    m['desc'] = fresh[m['title']]['desc']
            if lack[i:i + 50]:
                dump_json(os.path.join(d, 'meta.json'), list(meta.values()), indent=1)
        serial = 1
        for item in picks.split(','):
            item = item.strip()
            if not item:
                continue
            idx, _, label = item.partition(':')
            m = meta[int(idx)]
            if m['page'] in have:
                continue
            ok, why = verify_chain(base, m)   # 导出前逐张核实分类链
            if not ok:
                print('  跳过 #%d(%s):%s' % (m['idx'], why, m['title'][5:70]))
                continue
            big = os.path.join(d, '%03d-big.jpg' % m['idx'])
            try:
                if not os.path.exists(big):
                    open(big, 'wb').write(fetch(big_thumb(m)))
                im = Image.open(big).convert('RGB')
            except Exception as e:   # 单张取不到 / 坏图不拖累整轮
                print('  取不到大图 #%d(%s):%s' % (m['idx'], str(e)[:80], m['title'][5:70]), flush=True)
                continue
            im.thumbnail((BIG_SIDE, BIG_SIDE), Image.LANCZOS)
            while os.path.exists(os.path.join(out_dir, '%s-%02d.webp' % (base, serial))):   # 不覆盖已有编号
                serial += 1
            name = '%s-%02d.webp' % (base, serial)
            serial += 1
            im.save(os.path.join(out_dir, name), 'WEBP', quality=78, method=6)
            total += os.path.getsize(os.path.join(out_dir, name))
            data['photos'].append({
                'id': base, 'group': data['typeGroup'][base], 'file': 'assets/guess/' + name,
                'w': im.width, 'h': im.height, 'page': m['page'], 'author': m['artist'], 'license': m['license'],
                'livery': label,
            })
            have.add(m['page'])
            added += 1
            if added % 10 == 0:   # 中途断网 / 断电不丢进度:已入库的下次自动跳过
                dump_json(data_path, data)
                print('  …已入库 %d 张' % len(data['photos']), flush=True)
    data['updated'] = time.strftime('%Y-%m-%d')   # 题库日期跟着导出走
    dump_json(data_path, data)
    print('新增 %d 张(平均 %.0f KB/张),题库共 %d 张 → %s' % (added, total / 1024 / max(added, 1), len(data['photos']), data_path))


def expand_picks(picks):
    """
    挑图清单可以写成 @文件 或 @目录,免得命令行太长。文件里每行"机型=序号,序号:彩绘名",# 开头是注释;
    目录下所有 .txt 按这种格式合并着读(一个机型一个文件,挑完一款写一款)
    """
    out = []
    for p in picks:
        if not p.startswith('@'):
            out.append(p)
            continue
        path = p[1:]
        files = sorted(os.path.join(path, f) for f in os.listdir(path) if f.endswith('.txt')) if os.path.isdir(path) else [path]
        for f in files:
            out += [ln.strip() for ln in open(f, encoding='utf-8') if ln.strip() and not ln.lstrip().startswith('#')]
    return out


def cmd_chain(args):
    """调试:打印某机型第 n 张候选的分类链与机型正则命中情况"""
    tid, n = args.tid, args.n
    d = raw_dir(tid + ('-livery' if args.livery else ''))
    m = {x['idx']: x for x in json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))}[n]
    own = re.compile(TYPE_PAT[tid], re.I)
    print('标题:', m['title'])
    print('标题命中机型:', bool(own.search(m['title'])))
    lvl1 = m['cats']
    print('直属分类(%d):' % len(lvl1))
    for c in lvl1:
        print('   %s %s' % ('√' if own.search(c) else ' ', c))
    p1 = parents_of(lvl1)
    lvl2 = sorted({c for v in p1.values() for c in v})
    print('上一级(%d,其中命中机型 %d):' % (len(lvl2), sum(1 for c in lvl2 if own.search(c))))
    for c in lvl2:
        if own.search(c):
            print('   √', c)
    p2 = parents_of(lvl2)
    lvl3 = sorted({c for v in p2.values() for c in v})
    print('上两级(%d,其中命中机型 %d):' % (len(lvl3), sum(1 for c in lvl3 if own.search(c))))
    for c in lvl3:
        if own.search(c):
            print('   √', c)
    print('结论:', verify_chain(tid, m))


def cmd_nettest(args):
    """探一下外网通不通:维基接口 + 缩略图服务器各取一次"""
    try:
        d = api({'action': 'query', 'meta': 'siteinfo', 'siprop': 'general'}, tries=1)
        print('接口通:%s' % d.get('query', {}).get('general', {}).get('servername', 'commons'))
    except Exception as e:
        print('接口不通:%s' % e)
        return
    mp = os.path.join(RAW, 'b738', 'meta.json')
    meta = json.load(open(mp, encoding='utf-8')) if os.path.exists(mp) else []
    if meta:
        try:
            print('缩略图通:%d KB' % (len(fetch(meta[0]['thumb'], tries=1)) // 1024))
        except Exception as e:
            print('缩略图不通:%s' % e)


def cmd_check(args):
    """
    导出前预检,写法同 export(id=序号,序号:彩绘名)。默认不联网:标题 / 直属分类能定论的直接给结论,
    定不了的标"待核实";加 --net 才调接口查分类链。只报告,不写任何文件
    """
    stat = {}
    for spec in expand_picks(args.picks):
        tid, picks = spec.split('=')
        base = tid.replace('-livery', '')
        d = raw_dir(tid)
        meta = {m['idx']: m for m in json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))}
        cnt = stat.setdefault(base, [0, 0, 0])
        for item in picks.split(','):
            item = item.strip()
            if not item:
                continue
            m = meta[int(item.partition(':')[0])]
            own = re.compile(TYPE_PAT[base], re.I)
            if near_variant(base, m):
                ok, why = False, '相近型号'
            elif wrong_type(base, m):
                ok, why = False, '别款'
            elif any(own.search(t) for t in texts_of(m)):
                ok, why = True, '标题 / 分类 / 描述含型号'
            elif not args.net:
                ok, why = None, '待核实分类链'
            else:
                ok, why = verify_chain(base, m)
            cnt[0 if ok else 2 if ok is False else 1] += 1
            print('%-5s #%-3d %s %s  %s' % (base, m['idx'], '通过' if ok else '剔除' if ok is False else '待核实', why, m['title'][5:80]))
    for k, (a, b, c) in stat.items():
        print('%-6s 通过 %d  待核实 %d  剔除 %d' % (k, a, b, c))


def cmd_find(args):
    """按关键词找分类名,并列出直属文件数(分类名拿不准时用)"""
    for q in args.queries:
        d = api({'action': 'query', 'list': 'search', 'srsearch': q, 'srnamespace': 14, 'srlimit': 12})
        titles = [m['title'] for m in d.get('query', {}).get('search', [])]
        print('「%s」:' % q)
        for t, ci in cat_info(titles).items():
            print('   %-52s 文件 %5s 子类 %4s' % (t[9:], ci.get('files', 0), ci.get('subcats', 0)))


def cat_info(titles):
    d = api({'action': 'query', 'titles': '|'.join(titles), 'prop': 'categoryinfo'})
    return {p['title']: p.get('categoryinfo', {}) for p in d.get('query', {}).get('pages', []) if not p.get('missing')}


def cmd_prune(args):
    """清掉 assets/guess 里没被 guess.json 引用的题图(导出中途被打断时会留下几张孤儿文件)。默认只报告,--apply 才删"""
    data = json.load(open(os.path.join(REPO, 'data', 'guess.json'), encoding='utf-8'))
    used = {os.path.normpath(os.path.join(REPO, p['file'])) for p in data['photos']}
    out_dir = os.path.join(REPO, 'assets', 'guess')
    orphans = [f for f in sorted(os.listdir(out_dir)) if f.lower().endswith('.webp') and os.path.normpath(os.path.join(out_dir, f)) not in used]
    for f in orphans:
        print('  孤儿:%s(%d KB)' % (f, os.path.getsize(os.path.join(out_dir, f)) // 1024))
    if args.apply:
        for f in orphans:
            os.remove(os.path.join(out_dir, f))
    print('孤儿 %d 张(%s)' % (len(orphans), '已删除' if args.apply else '仅报告,未改动'))


def main():
    ap = argparse.ArgumentParser(description='看图猜机题图采集')
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('probe'); p.add_argument('ids', nargs='*'); p.set_defaults(fn=cmd_probe)
    p = sub.add_parser('find'); p.add_argument('queries', nargs='+'); p.set_defaults(fn=cmd_find)
    p = sub.add_parser('resheet'); p.add_argument('tags', nargs='+'); p.set_defaults(fn=cmd_resheet)
    p = sub.add_parser('verify'); p.add_argument('--apply', action='store_true'); p.set_defaults(fn=cmd_verify)
    p = sub.add_parser('prune'); p.add_argument('--apply', action='store_true'); p.set_defaults(fn=cmd_prune)
    p = sub.add_parser('nettest'); p.set_defaults(fn=cmd_nettest)
    p = sub.add_parser('check'); p.add_argument('picks', nargs='+'); p.add_argument('--net', action='store_true'); p.set_defaults(fn=cmd_check)
    p = sub.add_parser('chain'); p.add_argument('tid'); p.add_argument('n', type=int); p.add_argument('--livery', action='store_true'); p.set_defaults(fn=cmd_chain)
    p = sub.add_parser('collect'); p.add_argument('ids', nargs='+'); p.add_argument('--limit', type=int, default=160)
    p.add_argument('--keep', type=int, default=24); p.add_argument('--livery', action='store_true'); p.add_argument('--add', action='store_true')
    p.add_argument('--resume', action='store_true')
    p.set_defaults(fn=cmd_collect)
    p = sub.add_parser('export'); p.add_argument('picks', nargs='+'); p.set_defaults(fn=cmd_export)
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding='utf-8', line_buffering=True)
    args.fn(args)


if __name__ == '__main__':
    main()
