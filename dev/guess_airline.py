# -*- coding: utf-8 -*-
"""
guess_airline.py — 按航司 / 彩绘定向采集看图猜机题图(guess_photos.py 的配套工具,复用其接口与机型核实)

流程:
  python dev/guess_airline.py collect <航司键…> [--limit N] [--keep N] [--per-type N]
      采集 → ../_cache/ch-photos/al-<键>/(meta.json + 联系表 sheetN.jpg),逐张目检挑图
  python dev/guess_airline.py export @文件或目录
      把挑中的图转成 WebP 写入 data/guess.json(题图记 airline / livery)
  python dev/guess_airline.py prune --apply     清理 assets/guess 里没被题库引用的孤儿

挑图清单每行「键=序号,序号:彩绘名,…」,序号是联系表上的 #号;冒号后是彩绘名(可空)。
机型不从检索条件来,而是从文件的分类 / 标题认出来(CATS / TYPE_PAT),导出前仍逐张走 guess_photos.verify_chain。
原厂涂装(波音 / 空客等制造商自己的试飞 / 出厂涂装)按标题里的登记号剔除,联系表目检时再兜一道。
"""
import argparse
import io
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image  # noqa: E402

import guess_photos as G  # noqa: E402

# 航司键(与 data/airlines.json 的 id 一致) → 文件标题里的航司写法(每种写法单独检索,结果合并)
AIRLINES = {
    'ca': ['Air China'], 'mu': ['China Eastern'], 'cz': ['China Southern'], 'hu': ['Hainan Airlines'],
    '3u': ['Sichuan Airlines'], 'mf': ['XiamenAir', 'Xiamen Airlines'], 'zh': ['Shenzhen Airlines'],
    'sc': ['Shandong Airlines'], 'ho': ['Juneyao'], '9c': ['Spring Airlines'], 'fm': ['Shanghai Airlines'],
    'g5': ['China Express'], '8l': ['Lucky Air'], 'gj': ['Loong Air'], 'jd': ['Beijing Capital Airlines'],
    'gs': ['Tianjin Airlines'], 'bk': ['Okay Airways'], 'ns': ['Hebei Airlines'], 'eu': ['Chengdu Airlines'],
    'pn': ['West Air'], 'kn': ['China United'], 'ky': ['Kunming Airlines'], 'jy': ['9 Air'], 'dq': ['Donghai Airlines'],
    'gy': ['Colorful Guizhou'], 'sf': ['SF Airlines'], 'ck': ['China Cargo Airlines'],
    'cx': ['Cathay Pacific'], 'ka': ['Dragonair', 'Cathay Dragon'], 'hx': ['Hong Kong Airlines'],
    'uo': ['HK Express', 'Hong Kong Express'], 'nx': ['Air Macau'], 'ci': ['China Airlines'], 'br': ['EVA Air'],
    'it': ['Tigerair Taiwan'], 'jx': ['Starlux'],
}

# 彩绘专题:键 → (航司键, 检索式列表)。航司键为 None 表示不限定航司(航司从标题里认)。
# 检索式是「航司写法+彩绘词」(两者都必须出现在标题里)或单个彩绘词(词本身足够有辨识度,不再限定航司,
# 省检索次数——按「每个航司 × 每个词」全排列要三百多次检索,限流下跑不完)。
def _pairs(airs, words):
    return ['%s+%s' % (a, w) for a in airs for w in words]


LIVERIES = {
    'ana-sp': ('ana', _pairs(['All Nippon Airways', 'ANA'], ['Pokémon', 'Pokemon', 'Star Wars', 'R2-D2', 'BB-8', 'C-3PO', 'Rocket'])),
    'eva-kitty': ('br', _pairs(['EVA Air'], ['Hello Kitty', 'Sanrio', 'Gudetama', 'Bad Badtz-Maru'])),
    'jal-sp': ('jl', _pairs(['Japan Airlines', 'JAL'], ['Doraemon', 'Disney', 'Pokémon', 'One Piece', 'Shonen Jump', 'Dream Express'])),
    'eu-retro': (None, _pairs(['KLM', 'Lufthansa', 'Air France', 'British Airways', 'Swiss', 'Finnair', 'Austrian', 'Iberia'], ['Retro'])),
    'nz-art': ('nz', _pairs(['Air New Zealand'], ['Lord of the Rings', 'Hobbit', 'All Blacks', 'Smaug', 'Hobbiton'])),
    'me-sp': (None, _pairs(['Emirates', 'Etihad', 'Qatar Airways'], ['Wild Life', 'Formula 1', 'Expo']) + [
        'United for Wildlife', 'Real Madrid', 'FC Barcelona', 'Arsenal', 'Minecraft', 'AC Milan', 'Benfica',
        'Manchester City', 'Paris Saint-Germain', 'Bayern', 'Boca Juniors', 'AS Roma']),
    'sea-sp': (None, _pairs(['Singapore Airlines', 'Scoot', 'Malaysia Airlines', 'Garuda', 'Philippine Airlines', 'Cebu Pacific',
                             'VietJet', 'Vietnam Airlines', 'Thai Airways', 'Thai AirAsia', 'AirAsia'], ['livery', 'Star Alliance']) + [
        'SG50', 'Merdeka', 'Raya', 'Year of the', 'zodiac']),
    'eu-art': (None, _pairs(['Brussels Airlines', 'Icelandair', 'Finnair', 'Transavia', 'TAP', 'LOT', 'Turkish Airlines', 'Aegean'],
                            ['Aurora', 'northern lights'])
               + _pairs(['Brussels Airlines'], ['Flanders'])
               + _pairs(['airBaltic', 'Air Baltic'], ['Estonia', 'Lithuania', 'Hungary', 'Ukraine'])
               + ['Tintin', 'Tomorrowland', 'Magritte', 'Marimekko', 'Moomin', 'Angry Birds', 'Pikachu', 'Lord of the Rings', 'Rigetout']),
    'us-sp': (None, _pairs(['American Airlines', 'Delta', 'United Airlines', 'Air Canada'], ['Retro'])
              + _pairs(['Alaska Airlines'], ['Disney']) + _pairs(['Delta'], ['Heritage'])
              + ['Shamu', 'Florida One', 'Illinois One', 'Oregon One', 'Tennessee One', 'Colorado One', 'Maryland One', 'Nevada One',
                 'Arizona One', 'New Mexico One', 'Playboy', 'Her Art', 'Salmon', 'Moana', 'Trans-Canada']),
    'kr-sp': (None, _pairs(['Korean Air', 'Asiana', "T'way", 'Jin Air'], ['livery', 'Star Alliance', 'Aerospace'])),
    'aus-sp': (None, _pairs(['Qantas', 'Virgin Australia', 'Jetstar', 'Fiji Airways'], ['Aboriginal', 'Retro', 'Rugby', 'Olympic'])
               + ['Flying Art', 'Mural', 'Nalanji Dreaming', 'Wunala Dreaming']),
}
# 彩绘专题里按标题认航司(写进题图的 airline 字段;键与 data/airlines.json 的 id 一致,即小写 IATA)
FOREIGN = {
    'ana': ['All Nippon Airways', 'ANA'], 'jl': ['Japan Airlines', 'JAL'], 'nz': ['Air New Zealand'], 'kl': ['KLM'],
    'lh': ['Lufthansa'], 'afr': ['Air France'], 'baw': ['British Airways'], 'lx': ['Swiss'], 'ay': ['Finnair'],
    'os': ['Austrian'], 'ib': ['Iberia'], 'ek': ['Emirates'], 'ey': ['Etihad'], 'qr': ['Qatar Airways'],
    'sq': ['Singapore Airlines'], 'tr': ['Scoot'], 'mh': ['Malaysia Airlines'], 'ga': ['Garuda'],
    'pr': ['Philippine Airlines'], '5j': ['Cebu Pacific'], 'vj': ['VietJet'], 'vn': ['Vietnam Airlines'],
    'tg': ['Thai Airways'], 'fd': ['Thai AirAsia'], 'ak': ['AirAsia'], 'sn': ['Brussels Airlines'], 'fi': ['Icelandair'],
    'bt': ['airBaltic', 'Air Baltic'], 'ju': ['Air Serbia'], 'hv': ['Transavia'], 'tp': ['TAP'], 'lo': ['LOT'],
    'tk': ['Turkish Airlines'], 'a3': ['Aegean'], 'wn': ['Southwest'], 'as': ['Alaska Airlines'], 'dl': ['Delta'],
    'ual': ['United Airlines'], 'aa': ['American Airlines'], 'ac': ['Air Canada'], 'b6': ['JetBlue'], 'vs': ['Virgin Atlantic'],
    'f9': ['Frontier'], 'ha': ['Hawaiian'], 'ke': ['Korean Air'], 'oz': ['Asiana'], 'tw': ["T'way"], 'lj': ['Jin Air'],
    'qf': ['Qantas'], 'va': ['Virgin Australia'], 'jq': ['Jetstar'], 'fj': ['Fiji Airways'],
}
# 图鉴(airlines.json)未收录、但采了题图的航司:键 → 中文名(题图的 an 字段用)
AL_EXTRA = {
    'jy': '九元航空', 'dq': '东海航空', 'gy': '多彩贵州航空', 'ka': '港龙航空',
    'bt': '波罗的海航空', 'hv': '泛航航空', 'f9': '边疆航空',
}

# 制造商试飞 / 出厂登记号(波音 N7xxBX / N1xxBC,空客 F-Wxxx / D-AVXA / D-AXXA):这些多是原厂涂装
HOUSE_REG = r'\bF-W[A-Z]{3}\b|\bD-A[VX][A-Z]{2}\b|\bN(?:7[3-8]\d[A-Z]{2}|1\d{2}B[CZ]?|60\d[A-Z]{2}|78\d[A-Z]{2})\b'
HOUSE_WORDS = r'house (?:colou?rs|livery)|house scheme|boeing test|airbus test|flight test|prototype'


def tag_of(key):
    return 'al-' + key


def spec_of(key):
    """返回 (航司键, 检索式列表):航司专题是航司写法列表,彩绘专题见 LIVERIES"""
    if key in AIRLINES:
        return key, AIRLINES[key]
    return LIVERIES[key]


def queries_of(key):
    """
    检索式列表,结果合并。只写不分组的平铺式:带括号分组的检索式会被维基的检索后端一直判为「忙」;
    几十个 -intitle 排除词同样太重,不放检索式,改为在本地按标题筛。
    """
    _, specs = spec_of(key)
    out = []
    for s in specs:
        parts = s.split('+')
        out.append(' '.join('intitle:"%s"' % p for p in parts) + ' filetype:bitmap')
    return out


def title_ok(title):
    """本地按标题筛:只留 JPEG,去掉座舱 / 细节特写 / 截图 / 模型 / 事故等"""
    name = title.rsplit('/', 1)[-1]
    return bool(re.search(r'\.jpe?g$', name, re.I)) and not re.search(r'\b(%s)\b' % '|'.join(G.EXCLUDE_INTITLE), name, re.I)


def house_livery(info):
    t = info['title']
    return bool(re.search(HOUSE_WORDS, t, re.I) or re.search(HOUSE_REG, t))


def airline_of(title, default):
    """题图所属航司:航司专题直接用键;彩绘专题按标题里的航司写法认(整词匹配,LOT 不会撞上 pilot)"""
    for aid, names in {**AIRLINES, **FOREIGN}.items():
        if any(re.search(r'(?<![A-Za-z])' + re.escape(n.strip()) + r'(?![A-Za-z])', title, re.I) for n in names):
            return aid
    return default or ''


_AL_TABLE = {}


def airline_name(aid):
    """航司中文名:取涂装库 airlines 表(与航司图鉴同源,只读一次);图鉴未收录的用 AL_EXTRA"""
    if not _AL_TABLE:
        path = os.path.join(G.REPO, 'data', 'liveries.json')
        if os.path.exists(path):
            _AL_TABLE.update(json.load(open(path, encoding='utf-8')).get('airlines', {}))
    return (_AL_TABLE.get(aid) or {}).get('cn') or AL_EXTRA.get(aid, '')


def detect_type(info):
    """从文件分类认机型;分类只有家族名时退而看标题里的型号。认不出返回 None。
    标题里的长数字(维基相册编号 (12177773773)、登记号之外的数字串)先去掉——否则会被 777-3xx 这类正则误认成机型"""
    for tid, names in G.CATS.items():
        if any('Category:' + n in info['cats'] for n in names):
            return tid
    name = re.sub(r'\(\d{4,}\)|\b\d{5,}\b', '', info['title'])
    for tid, pat in G.TYPE_PAT.items():
        if re.search(pat, name, re.I) and not G.wrong_type(tid, dict(info, title=name)):
            return tid
    return None


def have_pages():
    data_path = os.path.join(G.REPO, 'data', 'guess.json')
    if not os.path.exists(data_path):
        return set()
    return {p['page'] for p in json.load(open(data_path, encoding='utf-8'))['photos']}


def search_all(queries, limit):
    """多条平铺检索式的结果合并(按标题去重)"""
    out, seen = [], set()
    for q in queries:
        for h in G.search_files(q, limit):
            if h['title'] not in seen and title_ok(h['title']):
                seen.add(h['title'])
                out.append(h)
    return out


def cmd_probe(args):
    keys = args.keys or (list(AIRLINES) + list(LIVERIES))
    for key in keys:
        try:
            hits = search_all(queries_of(key), 50)
            print('%-12s %d 条检索式 → 命中(本地筛后) %d' % (key, len(queries_of(key)), len(hits)), flush=True)
        except Exception as e:
            print('%-12s 失败 %r' % (key, e), flush=True)
        time.sleep(0.6)


def cmd_collect(args):
    """单个航司失败不影响后面的;--add 保留已采集的,只补新的"""
    failed = []
    for key in args.keys:
        try:
            collect_one(key, args)
        except Exception as e:
            print('%-12s 失败 %r' % (key, e), flush=True)
            failed.append(key)
        time.sleep(1)
    if failed:
        print('失败的(重跑一遍即可续采):', ' '.join(failed), flush=True)


def collect_one(key, args):
    air, _ = spec_of(key)
    tag = tag_of(key)
    hits = search_all(queries_of(key), args.limit)
    have = have_pages()
    infos = []
    for i in range(0, len(hits), 50):
        for x in G.file_info([h['title'] for h in hits[i:i + 50]], usage=False):
            tid = detect_type(x)
            if not tid or x['page'] in have or not G.wanted(x) or house_livery(x):
                continue
            if G.near_variant(tid, x) or G.wrong_type(tid, x):
                continue
            infos.append(dict(x, tid=tid, airline=airline_of(x['title'], air)))
        time.sleep(0.3)
    infos.sort(key=G.rank_key, reverse=True)
    picked, per = [], {}
    for x in infos:
        if per.get(x['tid'], 0) >= args.per_type:
            continue
        per[x['tid']] = per.get(x['tid'], 0) + 1
        picked.append(x)
        if len(picked) >= args.keep:
            break
    d = G.raw_dir(tag)
    meta_path = os.path.join(d, 'meta.json')
    meta = json.load(open(meta_path, encoding='utf-8')) if args.add and os.path.exists(meta_path) else []
    seen = {m['title'] for m in meta}
    for info in picked:
        if info['title'] in seen:
            continue
        try:
            blob = G.fetch(info['thumb'])
            im = Image.open(io.BytesIO(blob))
            im.load()
            if im.width < 700:
                continue
            idx = len(meta) + 1
            im.convert('RGB').save(os.path.join(d, '%03d.jpg' % idx), quality=88)
            meta.append(dict(info, idx=idx))
            seen.add(info['title'])
        except Exception as e:
            print('  下载失败', info['title'][:50], repr(e)[:80], flush=True)
    G.dump_json(meta_path, meta, indent=1)
    G.make_sheet(tag)
    print('%-12s 命中 %d → 合格 %d → 联系表 %d 张(机型 %d 种): %s' % (
        tag, len(hits), len(infos), len(meta), len({m['tid'] for m in meta}), os.path.join(d, 'sheet')), flush=True)


def cmd_export(args):
    """挑中的图转 WebP 写入 data/guess.json;清单行「键=序号:彩绘名,…」"""
    data_path = os.path.join(G.REPO, 'data', 'guess.json')
    data = json.load(open(data_path, encoding='utf-8'))
    have = {p['page'] for p in data['photos']}
    out_dir = os.path.join(G.REPO, 'assets', 'guess')
    os.makedirs(out_dir, exist_ok=True)
    added = total = 0
    for spec in G.expand_picks(args.picks):
        key, picks = spec.split('=', 1)
        air, _ = spec_of(key)
        d = G.raw_dir(tag_of(key))
        meta = {m['idx']: m for m in json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))}
        # 还没取文件描述的补取一次,核实才有依据(分类常只写家族名,描述里才有客户代码)
        lack = [meta[int(it.partition(':')[0])] for it in picks.split(',') if it.strip() and not meta[int(it.partition(':')[0])].get('desc')]
        for i in range(0, len(lack), 50):
            fresh = {x['title']: x for x in G.file_info([m['title'] for m in lack[i:i + 50]], thumb_w=G.PREVIEW_W, usage=False)}
            for m in lack[i:i + 50]:
                if m['title'] in fresh:
                    m['cats'] = fresh[m['title']]['cats']
                    m['desc'] = fresh[m['title']]['desc']
        if lack:
            G.dump_json(os.path.join(d, 'meta.json'), list(meta.values()), indent=1)
        for item in picks.split(','):
            item = item.strip()
            if not item:
                continue
            idx, _, label = item.partition(':')
            m = meta[int(idx)]
            if m['page'] in have:
                continue
            ok, why = G.verify_chain(detect_type(m) or m['tid'], m)   # 导出前逐张核实分类链(机型按当前规则再认一次)
            if not ok:
                print('  跳过 #%d(%s):%s' % (m['idx'], why, m['title'][5:70]), flush=True)
                continue
            big = os.path.join(d, '%03d-big.jpg' % m['idx'])
            try:
                if not os.path.exists(big):
                    open(big, 'wb').write(G.fetch(G.big_thumb(m)))
                im = Image.open(big).convert('RGB')
            except Exception as e:   # 单张取不到 / 坏图不拖累整轮
                print('  取不到大图 #%d(%s):%s' % (m['idx'], str(e)[:80], m['title'][5:70]), flush=True)
                continue
            im.thumbnail((G.BIG_SIDE, G.BIG_SIDE), Image.LANCZOS)
            serial = 1
            while os.path.exists(os.path.join(out_dir, '%s-%02d.webp' % (m['tid'], serial))):   # 不覆盖已有编号
                serial += 1
            name = '%s-%02d.webp' % (m['tid'], serial)
            im.save(os.path.join(out_dir, name), 'WEBP', quality=78, method=6)
            total += os.path.getsize(os.path.join(out_dir, name))
            aid = m.get('airline') or air or ''
            data['photos'].append({
                'id': m['tid'], 'group': data['typeGroup'][m['tid']], 'file': 'assets/guess/' + name,
                'airline': aid, 'an': airline_name(aid), 'w': im.width, 'h': im.height, 'page': m['page'],
                'author': m['artist'], 'license': m['license'], 'livery': label,
            })
            have.add(m['page'])
            added += 1
            if added % 10 == 0:   # 中途断网 / 断电不丢进度:已入库的下次自动跳过
                G.dump_json(data_path, data)
                print('  …已入库 %d 张' % len(data['photos']), flush=True)
    data['updated'] = time.strftime('%Y-%m-%d')
    G.dump_json(data_path, data)
    print('新增 %d 张(平均 %.0f KB/张),题库共 %d 张 → %s' % (added, total / 1024 / max(added, 1), len(data['photos']), data_path))


def cmd_prune(args):
    data = json.load(open(os.path.join(G.REPO, 'data', 'guess.json'), encoding='utf-8'))
    used = {p['file'] for p in data['photos']}
    out_dir = os.path.join(G.REPO, 'assets', 'guess')
    orphan = [f for f in os.listdir(out_dir) if 'assets/guess/' + f not in used]
    for f in orphan:
        print('  孤儿', f)
    if args.apply:
        for f in orphan:
            os.remove(os.path.join(out_dir, f))
    print('孤儿 %d 张%s' % (len(orphan), ',已清理' if args.apply else '(加 --apply 才删)'))


def main():
    p = argparse.ArgumentParser(description='按航司 / 彩绘定向采集看图猜机题图')
    sub = p.add_subparsers(dest='cmd', required=True)
    q = sub.add_parser('probe'); q.add_argument('keys', nargs='*'); q.set_defaults(fn=cmd_probe)
    q = sub.add_parser('collect'); q.add_argument('keys', nargs='+'); q.add_argument('--limit', type=int, default=200)
    q.add_argument('--keep', type=int, default=24); q.add_argument('--per-type', type=int, default=5)
    q.add_argument('--add', action='store_true'); q.set_defaults(fn=cmd_collect)
    q = sub.add_parser('export'); q.add_argument('picks', nargs='+'); q.set_defaults(fn=cmd_export)
    q = sub.add_parser('prune'); q.add_argument('--apply', action='store_true'); q.set_defaults(fn=cmd_prune)
    args = p.parse_args()
    args.fn(args)


if __name__ == '__main__':
    main()
