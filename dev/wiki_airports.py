# -*- coding: utf-8 -*-
"""
wiki_airports.py — 机场资料的取数工具(P17;接口与 wikitext 解析复用 wiki_fetch.py)
资料来自英文维基百科的信息框(代码 / 通航年份 / 海拔 / 跑道 / 吞吐量)与条目坐标、维基数据(IATA 交叉核对 / 中文名兜底)、
中文维基百科(中文名与首段简介)。查不到的字段留空并记入 approx,不在工具里编。
名册(AP_SEED)人工维护:收录哪些机场、所属国家 / 城市、时区。

  python dev/wiki_airports.py airports [--limit N] [--only hnd,sin] [--refresh | --reparse]
      取数 → ../_cache/research/ap_raw.json(先落盘;已有条目且未加 --refresh / --reparse 时只补缺的;
      --refresh 重取正文,--reparse 按缓存的信息框字段重新解析,不联网)
  python dev/wiki_airports.py airports-apply
      取数结果写成 data/airports-asia.json(国外机场单独一个文件;国内 287 座仍在 data/airports.json)
"""
import argparse
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wiki_fetch import G, WD_API, REPO, clean, en_pages, http_json, infobox, lead, norm_zh, year_of, zh_summary  # noqa: E402,F401

# ---------------------------------------------------------------- 机场
AP_OUT = os.path.join(os.path.dirname(REPO), '_cache', 'research', 'ap_raw.json')
AP_SUBS = ('东亚', '东南亚', '北亚', '中亚', '西亚', '南亚')
# 分区 → [(IATA, 英文维基条目名, 国家代码, 国家中文名, 城市中文名, 时区)]
# 中国内地 / 港澳台机场已在 data/airports.json 里,这里只列亚洲其他国家的较大机场
AP_SEED = {
    '东亚': [
        ('HND', 'Haneda Airport', 'JP', '日本', '东京', 'UTC+9'), ('NRT', 'Narita International Airport', 'JP', '日本', '东京', 'UTC+9'),
        ('KIX', 'Kansai International Airport', 'JP', '日本', '大阪', 'UTC+9'), ('ITM', 'Osaka International Airport', 'JP', '日本', '大阪', 'UTC+9'),
        ('NGO', 'Chūbu Centrair International Airport', 'JP', '日本', '名古屋', 'UTC+9'), ('FUK', 'Fukuoka Airport', 'JP', '日本', '福冈', 'UTC+9'),
        ('CTS', 'New Chitose Airport', 'JP', '日本', '札幌', 'UTC+9'), ('OKA', 'Naha Airport', 'JP', '日本', '那霸', 'UTC+9'),
        ('ICN', 'Incheon International Airport', 'KR', '韩国', '首尔', 'UTC+9'), ('GMP', 'Gimpo International Airport', 'KR', '韩国', '首尔', 'UTC+9'),
        ('PUS', 'Gimhae International Airport', 'KR', '韩国', '釜山', 'UTC+9'), ('CJU', 'Jeju International Airport', 'KR', '韩国', '济州', 'UTC+9'),
        ('FNJ', 'Pyongyang Sunan International Airport', 'KP', '朝鲜', '平壤', 'UTC+9'),
        ('UBN', 'Chinggis Khaan International Airport', 'MN', '蒙古', '乌兰巴托', 'UTC+8'),
    ],
    '东南亚': [
        ('SIN', 'Changi Airport', 'SG', '新加坡', '新加坡', 'UTC+8'),
        ('KUL', 'Kuala Lumpur International Airport', 'MY', '马来西亚', '吉隆坡', 'UTC+8'), ('PEN', 'Penang International Airport', 'MY', '马来西亚', '槟城', 'UTC+8'),
        ('BKI', 'Kota Kinabalu International Airport', 'MY', '马来西亚', '亚庇', 'UTC+8'), ('KCH', 'Kuching International Airport', 'MY', '马来西亚', '古晋', 'UTC+8'),
        ('BKK', 'Suvarnabhumi Airport', 'TH', '泰国', '曼谷', 'UTC+7'), ('DMK', 'Don Mueang International Airport', 'TH', '泰国', '曼谷', 'UTC+7'),
        ('HKT', 'Phuket International Airport', 'TH', '泰国', '普吉', 'UTC+7'), ('CNX', 'Chiang Mai International Airport', 'TH', '泰国', '清迈', 'UTC+7'),
        ('SGN', 'Tan Son Nhat International Airport', 'VN', '越南', '胡志明市', 'UTC+7'), ('HAN', 'Noi Bai International Airport', 'VN', '越南', '河内', 'UTC+7'),
        ('DAD', 'Da Nang International Airport', 'VN', '越南', '岘港', 'UTC+7'), ('CXR', 'Cam Ranh International Airport', 'VN', '越南', '芽庄', 'UTC+7'),
        ('MNL', 'Ninoy Aquino International Airport', 'PH', '菲律宾', '马尼拉', 'UTC+8'), ('CEB', 'Mactan–Cebu International Airport', 'PH', '菲律宾', '宿务', 'UTC+8'),
        ('CRK', 'Clark International Airport', 'PH', '菲律宾', '克拉克', 'UTC+8'),
        ('CGK', 'Soekarno–Hatta International Airport', 'ID', '印度尼西亚', '雅加达', 'UTC+7'), ('DPS', 'Ngurah Rai International Airport', 'ID', '印度尼西亚', '登巴萨', 'UTC+8'),
        ('SUB', 'Juanda International Airport', 'ID', '印度尼西亚', '泗水', 'UTC+7'), ('KNO', 'Kualanamu International Airport', 'ID', '印度尼西亚', '棉兰', 'UTC+7'),
        ('UPG', 'Sultan Hasanuddin International Airport', 'ID', '印度尼西亚', '望加锡', 'UTC+8'),
        ('PNH', 'Phnom Penh International Airport', 'KH', '柬埔寨', '金边', 'UTC+7'), ('SAI', 'Siem Reap–Angkor International Airport', 'KH', '柬埔寨', '暹粒', 'UTC+7'),
        ('VTE', 'Wattay International Airport', 'LA', '老挝', '万象', 'UTC+7'), ('LPQ', 'Luang Prabang International Airport', 'LA', '老挝', '琅勃拉邦', 'UTC+7'),
        ('RGN', 'Yangon International Airport', 'MM', '缅甸', '仰光', 'UTC+6:30'),
        ('BWN', 'Brunei International Airport', 'BN', '文莱', '斯里巴加湾市', 'UTC+8'),
        ('DIL', 'President Nicolau Lobato International Airport', 'TL', '东帝汶', '帝力', 'UTC+9'),
    ],
    '北亚': [
        ('SVO', 'Sheremetyevo International Airport', 'RU', '俄罗斯', '莫斯科', 'UTC+3'), ('DME', 'Domodedovo International Airport', 'RU', '俄罗斯', '莫斯科', 'UTC+3'),
        ('LED', 'Pulkovo Airport', 'RU', '俄罗斯', '圣彼得堡', 'UTC+3'), ('OVB', 'Tolmachevo Airport', 'RU', '俄罗斯', '新西伯利亚', 'UTC+7'),
        ('SVX', 'Koltsovo Airport', 'RU', '俄罗斯', '叶卡捷琳堡', 'UTC+5'), ('VVO', 'Vladivostok International Airport', 'RU', '俄罗斯', '符拉迪沃斯托克', 'UTC+10'),
        ('KHV', 'Khabarovsk Novy Airport', 'RU', '俄罗斯', '哈巴罗夫斯克', 'UTC+10'), ('UUS', 'Yuzhno-Sakhalinsk Airport', 'RU', '俄罗斯', '南萨哈林斯克', 'UTC+11'),
        ('IKT', 'Irkutsk Airport', 'RU', '俄罗斯', '伊尔库茨克', 'UTC+8'), ('KJA', 'Krasnoyarsk International Airport', 'RU', '俄罗斯', '克拉斯诺亚尔斯克', 'UTC+7'),
        ('UUD', 'Baikal International Airport', 'RU', '俄罗斯', '乌兰乌德', 'UTC+8'),
    ],
    '中亚': [
        ('ALA', 'Almaty International Airport', 'KZ', '哈萨克斯坦', '阿拉木图', 'UTC+5'), ('NQZ', 'Nursultan Nazarbayev International Airport', 'KZ', '哈萨克斯坦', '阿斯塔纳', 'UTC+5'),
        ('TAS', 'Tashkent International Airport', 'UZ', '乌兹别克斯坦', '塔什干', 'UTC+5'), ('SKD', 'Samarkand International Airport', 'UZ', '乌兹别克斯坦', '撒马尔罕', 'UTC+5'),
        ('FRU', 'Manas International Airport', 'KG', '吉尔吉斯斯坦', '比什凯克', 'UTC+6'),
        ('DYU', 'Dushanbe International Airport', 'TJ', '塔吉克斯坦', '杜尚别', 'UTC+5'),
        ('ASB', 'Ashgabat International Airport', 'TM', '土库曼斯坦', '阿什哈巴德', 'UTC+5'),
    ],
    '西亚': [
        ('IST', 'Istanbul Airport', 'TR', '土耳其', '伊斯坦布尔', 'UTC+3'), ('SAW', 'Sabiha Gökçen International Airport', 'TR', '土耳其', '伊斯坦布尔', 'UTC+3'),
        ('ESB', 'Esenboğa Airport', 'TR', '土耳其', '安卡拉', 'UTC+3'), ('AYT', 'Antalya Airport', 'TR', '土耳其', '安塔利亚', 'UTC+3'),
        ('DXB', 'Dubai International Airport', 'AE', '阿联酋', '迪拜', 'UTC+4'), ('DWC', 'Al Maktoum International Airport', 'AE', '阿联酋', '迪拜', 'UTC+4'),
        ('AUH', 'Zayed International Airport', 'AE', '阿联酋', '阿布扎比', 'UTC+4'), ('SHJ', 'Sharjah International Airport', 'AE', '阿联酋', '沙迦', 'UTC+4'),
        ('DOH', 'Hamad International Airport', 'QA', '卡塔尔', '多哈', 'UTC+3'),
        ('RUH', 'King Khalid International Airport', 'SA', '沙特阿拉伯', '利雅得', 'UTC+3'), ('JED', 'King Abdulaziz International Airport', 'SA', '沙特阿拉伯', '吉达', 'UTC+3'),
        ('DMM', 'King Fahd International Airport', 'SA', '沙特阿拉伯', '达曼', 'UTC+3'), ('MED', 'Prince Mohammad bin Abdulaziz International Airport', 'SA', '沙特阿拉伯', '麦地那', 'UTC+3'),
        ('MCT', 'Muscat International Airport', 'OM', '阿曼', '马斯喀特', 'UTC+4'), ('KWI', 'Kuwait International Airport', 'KW', '科威特', '科威特城', 'UTC+3'),
        ('BAH', 'Bahrain International Airport', 'BH', '巴林', '穆哈拉格', 'UTC+3'), ('TLV', 'Ben Gurion Airport', 'IL', '以色列', '特拉维夫', 'UTC+2'),
        ('AMM', 'Queen Alia International Airport', 'JO', '约旦', '安曼', 'UTC+3'), ('BEY', 'Beirut Rafic Hariri International Airport', 'LB', '黎巴嫩', '贝鲁特', 'UTC+2'),
        ('LCA', 'Larnaca International Airport', 'CY', '塞浦路斯', '拉纳卡', 'UTC+2'),
        ('IKA', 'Imam Khomeini International Airport', 'IR', '伊朗', '德黑兰', 'UTC+3:30'), ('THR', 'Mehrabad Airport', 'IR', '伊朗', '德黑兰', 'UTC+3:30'),
        ('TBS', 'Tbilisi International Airport', 'GE', '格鲁吉亚', '第比利斯', 'UTC+4'), ('EVN', 'Zvartnots International Airport', 'AM', '亚美尼亚', '埃里温', 'UTC+4'),
        ('GYD', 'Heydar Aliyev International Airport', 'AZ', '阿塞拜疆', '巴库', 'UTC+4'),
        ('BGW', 'Baghdad International Airport', 'IQ', '伊拉克', '巴格达', 'UTC+3'), ('EBL', 'Erbil International Airport', 'IQ', '伊拉克', '埃尔比勒', 'UTC+3'),
        ('DAM', 'Damascus International Airport', 'SY', '叙利亚', '大马士革', 'UTC+3'), ('SAH', 'Sanaa International Airport', 'YE', '也门', '萨那', 'UTC+3'),
        ('KBL', 'Kabul International Airport', 'AF', '阿富汗', '喀布尔', 'UTC+4:30'),
    ],
    '南亚': [
        ('DEL', 'Indira Gandhi International Airport', 'IN', '印度', '德里', 'UTC+5:30'), ('BOM', 'Chhatrapati Shivaji Maharaj International Airport', 'IN', '印度', '孟买', 'UTC+5:30'),
        ('BLR', 'Kempegowda International Airport', 'IN', '印度', '班加罗尔', 'UTC+5:30'), ('MAA', 'Chennai International Airport', 'IN', '印度', '金奈', 'UTC+5:30'),
        ('HYD', 'Rajiv Gandhi International Airport', 'IN', '印度', '海得拉巴', 'UTC+5:30'), ('CCU', 'Netaji Subhas Chandra Bose International Airport', 'IN', '印度', '加尔各答', 'UTC+5:30'),
        ('COK', 'Cochin International Airport', 'IN', '印度', '科钦', 'UTC+5:30'), ('AMD', 'Sardar Vallabhbhai Patel International Airport', 'IN', '印度', '艾哈迈达巴德', 'UTC+5:30'),
        ('LHE', 'Allama Iqbal International Airport', 'PK', '巴基斯坦', '拉合尔', 'UTC+5'), ('ISB', 'Islamabad International Airport', 'PK', '巴基斯坦', '伊斯兰堡', 'UTC+5'),
        ('KHI', 'Jinnah International Airport', 'PK', '巴基斯坦', '卡拉奇', 'UTC+5'),
        ('DAC', 'Shahjalal International Airport', 'BD', '孟加拉国', '达卡', 'UTC+6'), ('CGP', 'Shah Amanat International Airport', 'BD', '孟加拉国', '吉大港', 'UTC+6'),
        ('CMB', 'Bandaranaike International Airport', 'LK', '斯里兰卡', '科伦坡', 'UTC+5:30'),
        ('KTM', 'Tribhuvan International Airport', 'NP', '尼泊尔', '加德满都', 'UTC+5:45'), ('PKR', 'Pokhara International Airport', 'NP', '尼泊尔', '博卡拉', 'UTC+5:45'),
        ('PBH', 'Paro Airport', 'BT', '不丹', '帕罗', 'UTC+6'), ('MLE', 'Velana International Airport', 'MV', '马尔代夫', '马累', 'UTC+5'),
    ],
}
AP_ZH = {   # 机场名修正(优先于中文维基条目名:中文维基用了异体译名时),键为 IATA;仍按规则决定是否加城市名前缀
    'BKK': '素万那普机场', 'HKT': '普吉国际机场', 'AUH': '扎耶德国际机场', 'EBL': '埃尔比勒国际机场',
}
AP_CN = {   # 完整中文名修正(不再加城市名前缀),键为 IATA
    'BWN': '文莱国际机场', 'KWI': '科威特国际机场', 'PHH': '博卡拉国际机场', 'KJA': '克拉斯诺亚尔斯克国际机场',
}
AP_KEEP = ('coord', 'zh_title', 'zh_name', 'intro', 'wd_iata', 'wd_zh')   # 重新取正文时沿用上次补齐的字段
AP_FIX = {   # 条目数据有误时的人工修正:键为 IATA,值为要覆盖的字段 + 追加的 approx
    'DME': {'pax': None, 'approx': ['pax', 'paxYear']},   # 条目写「2018 年 1560 万」,可它自己的脚注说 2017 年峰值 3060 万、这个数「不到一半」,年份对不上,不采用
}


def ap_rows():
    for sub in AP_SUBS:
        for r in AP_SEED[sub]:
            yield dict(zip(('iata', 'title', 'iso2', 'country', 'city', 'tz'), r), subregion=sub)


def coord_from_param(v):
    """信息框 coordinates 字段({{coord|35|33|17|N|139|46|18|E|…}})→ (lat, lon)"""
    m = re.search(r'(\d+(?:\.\d+)?)\|(\d+(?:\.\d+)?)?\|?(\d+(?:\.\d+)?)?\|?\s*([NS])\s*\|.*?(\d+(?:\.\d+)?)\|(\d+(?:\.\d+)?)?\|?(\d+(?:\.\d+)?)?\|?\s*([EW])', v or '')
    if not m:
        return None
    dms = lambda a, b, c: float(a) + float(b or 0) / 60 + float(c or 0) / 3600   # noqa: E731
    lat, lon = dms(m[1], m[2], m[3]), dms(m[5], m[6], m[7])
    return (round(-lat if m[4] == 'S' else lat, 5), round(-lon if m[8] == 'W' else lon, 5))


def plain(v):
    """wikitext → 只留模板之外的文字:{{increase}} / {{efn|…}} 这类模板整个换成空格(里面的数字、量词都不算数)"""
    v = re.sub(r'<ref[^>]*>.*?</ref>|<ref[^>]*/>', ' ', v or '', flags=re.S | re.I)
    v = re.sub(r'<!--.*?-->', ' ', v, flags=re.S)
    for _ in range(8):
        if '{{' not in v:
            break
        v = re.sub(r'\{\{[^{}]*\}\}', ' ', v)
    v = re.sub(r'\[\[[^\]|]*\|([^\]]*)\]\]', r'\1', v)
    v = re.sub(r'\[\[([^\]]*)\]\]', r'\1', v)
    v = re.sub(r"''+", '', v)
    return re.sub(r'<[^>]+>|&[a-z]+;?', ' ', v).strip()


def qty(v):
    """信息框里的数量 → 数值:模板之外取第一个数,认 13.2M / 1.5B 这类后缀与 million / billion 量词;认不出返回 None"""
    s = plain(v)
    m = re.search(r'\d[\d,]*(?:\.\d+)?(?:\s*[MBK]\b)?', s, re.I)
    if not m:
        m = re.search(r'\d[\d,]*(?:\.\d+)?', clean(v or ''))   # 数值本身写在模板里的(如 {{ntsy|68,264,000}})
    if not m:
        return None
    tok = m.group(0).replace(',', '').replace(' ', '')
    n = float(re.match(r'[\d.]+', tok).group(0))
    if tok[-1:] in ('M', 'm') or re.search(r'\bmillion\b', s, re.I):
        n *= 1e6
    elif tok[-1:] in ('B', 'b') or re.search(r'\bbillion\b', s, re.I):
        n *= 1e9
    elif tok[-1:] in ('K', 'k'):
        n *= 1e3
    return n


def tonne_factor(h):
    """货邮表头里的单位 → 折成公吨的系数(没写单位按公吨):Cargo (in kg) / Cargo (short tons) / Freight (thousands of tonnes)…"""
    hl = h.lower()
    f = 1e-3 if re.search(r'\bkg\b|kilogram', hl) else 0.4536e-3 if re.search(r'\blbs?\b|pound', hl) else 0.9072 if 'short ton' in hl else 1.016 if 'long ton' in hl else 1.0
    return f * (1e3 if 'thousand' in hl else 1)


NOTE_AHEAD = r'<ref|\{\{\s*(?:efn|refn|notetag)\b|<!--'   # 跑道编号后面常跟着脚注,脚注里的文字不算编号


def parse_fields(f_raw, coords):
    """
    信息框字段 → 取数结果。多数条目的键用下划线(模板文档里写的是连字符),统一成连字符。
    统计数据有两种写法:stat-year + statN-header / statN-data(表头 Total passengers / Domestic passengers / Cargo (tonnes)…),
    或老式的 p1 / p1pax / c1cargo / passengers / cargo。吞吐量单位:旅客折成人次,货邮折成公吨。
    """
    f = {k.replace('_', '-'): v for k, v in f_raw.items()}
    ft = lambda k: qty(f.get(k))   # noqa: E731
    elev = ft('elevation-m') if ft('elevation-m') else (ft('elevation-f') or 0) * 0.3048   # elevation-m 本身就是米
    runways = []
    for n in range(1, 9):
        ident = plain(re.split(NOTE_AHEAD, f.get('r%d-number' % n, ''), flags=re.I)[0])
        length = ft('r%d-length-m' % n) or (ft('r%d-length-f' % n) or 0) * 0.3048
        if ident:
            runways.append({'id': ident, 'length': int(round(length)) if length else None})
    stats = [(plain(f.get('stat%d-header' % n, '')), f.get('stat%d-data' % n, '')) for n in range(1, 9)]
    has = lambda h, w: bool(re.search(w, h, re.I))   # noqa: E731
    totals = [qty(d) for h, d in stats if has(h, 'passenger') and not has(h, 'domestic|international|transit')]
    parts = [qty(d) for h, d in stats if has(h, 'passenger') and has(h, 'domestic|international') and not has(h, 'transit')]
    pax = next((v for v in totals if v), None)
    if pax is None and len(parts) == 2 and all(parts):
        pax = sum(parts)   # 信息框只分列国内 / 国际两项时相加
    cargo = None
    for h, d in stats:
        if has(h, 'cargo|freight') and not has(h, 'mail') and qty(d):
            cargo = qty(d) * tonne_factor(h)
            break
    pax_year = f.get('stat-year') or f.get('p1') or f.get('pax-stat-year') or ''
    if pax is None:
        pax = ft('p1pax') or ft('passengers') or ((ft('mpax') or 0) * 1e6 or None)
    if cargo is None:
        cargo = ft('c1cargo') or ft('mcargo')
        if cargo is None and ft('cargo') and re.search(r'\by(es)?\b', f.get('metric-cargo', ''), re.I):
            cargo = ft('cargo')   # 老写法的 cargo 默认是短吨,标了 metric-cargo = yes 才是公吨
    opened = year_of(f.get('opened', ''))
    return {
        'iata': clean(f.get('iata', '')).upper()[:3], 'icao': clean(f.get('icao', '')).upper()[:4],
        'en_name': clean(f.get('name', '')), 'opened': opened, 'elevationM': int(round(elev)) if elev else None,
        'coord': list(coords) if coords else coord_from_param(f.get('coordinates', '')), 'runways': runways,   # 没拿到条目坐标时退而解析信息框的 coordinates
        'pax': round(pax / 10000, 1) if pax else None, 'paxYearLabel': clean(pax_year), 'paxYear': year_of(pax_year),
        'cargo': round(cargo / 10000, 1) if cargo else None,
        'city_en': clean(f.get('city-served', '')), 'type_en': clean(f.get('type', '')),
    }


def wd_by_titles(titles):
    """英文维基条目名 → {小写条目名: {zh: 中文名(简体优先), iata}}(维基数据 P238 = 机场 IATA;信息框里的代码偶有写错,以这里为准)"""
    d = http_json(WD_API, {'action': 'wbgetentities', 'sites': 'enwiki', 'titles': '|'.join(titles), 'format': 'json',
                           'props': 'labels|claims|sitelinks', 'languages': 'zh-hans|zh-cn|zh-hant|zh|en'})
    out = {}
    for ent in (d.get('entities') or {}).values():
        title = ((ent.get('sitelinks') or {}).get('enwiki') or {}).get('title', '')
        labels = ent.get('labels') or {}
        iata = ''
        for c in (ent.get('claims') or {}).get('P238', []):
            v = ((c.get('mainsnak') or {}).get('datavalue') or {}).get('value')
            if v:
                iata = v
        if title:
            zh = next((labels[c]['value'] for c in ('zh-hans', 'zh-cn', 'zh', 'zh-hant', 'en') if labels.get(c)), '')
            out[title.lower()] = {'zh': zh if re.search(r'[\u4e00-\u9fff]', zh) else '', 'iata': iata.upper()}
    return out


def cmd_airports(args):
    """
    增量取数:正文只取名册里没有的条目(--refresh 全部重取,已补齐的坐标 / 中文名沿用;--reparse 不联网,
    按缓存的信息框字段重新解析——调整解析规则后用);坐标与中文条目名、中文摘要只补缺的。
    与正文分开查(响应过大时接口会分批截断),并跟随 continue 游标翻页。
    """
    rows = list(ap_rows())
    if args.only:
        want = {x.strip().upper() for x in args.only.split(',')}
        rows = [r for r in rows if r['iata'].upper() in want]
    if args.limit:
        rows = rows[:args.limit]
    raw = json.load(open(AP_OUT, encoding='utf-8')) if os.path.exists(AP_OUT) else {'updated': '', 'airports': []}
    have = {x['seed']['title']: x for x in raw['airports']}
    todo = [r for r in rows if args.refresh or args.reparse or r['title'] not in have]
    print('名册 %d 座,其中待处理 %d 座' % (len(rows), len(todo)), flush=True)

    # 1) 英文维基百科:整页 wikitext,20 座一批;信息框字段随结果缓存(键 'f')
    todo_net = [r for r in todo if not (args.reparse and (have.get(r['title']) or {}).get('f'))]
    for i in range(0, len(todo_net), 20):
        batch = todo_net[i:i + 20]
        pages, go = en_pages(action='query', prop='revisions', rvprop='content', rvslots='main',
                             titles='|'.join(r['title'] for r in batch), redirects='1')
        for r in batch:
            title = r['title']
            for _ in range(3):
                title = go.get(title, title)
            p = pages.get(title) or {}
            if p.get('missing') or not p.get('revisions'):
                print('  %s 条目不存在:%s' % (r['iata'], r['title']), flush=True)
                continue
            old = have.get(r['title']) or {}
            fields = infobox(p['revisions'][0]['slots']['main']['content'], 'airport')
            row = dict(seed=r, title=title, page='https://en.wikipedia.org/wiki/' + title.replace(' ', '_'), zh_title='',
                       f=fields, **parse_fields(fields, None))
            row.update({k: old[k] for k in AP_KEEP if old.get(k)})
            have[r['title']] = row
        print('  英文维基正文 %d/%d' % (min(i + 20, len(todo_net)), len(todo_net)), flush=True)
    for r in todo:
        old = have.get(r['title']) or {}
        if args.reparse and old.get('f'):
            row = dict(old, **parse_fields(old['f'], None))
            row.update({k: old[k] for k in AP_KEEP if old.get(k)})
            have[r['title']] = row
    order = {r['title']: n for n, r in enumerate(ap_rows())}
    rows_all = sorted(have.values(), key=lambda x: order.get(x['seed']['title'], 999))

    # 2) 维基数据:IATA 交叉核对 + 中文名兜底
    need = [x for x in rows_all if not (x.get('wd_iata') or x.get('wd_zh'))]
    for i in range(0, len(need), 50):
        try:
            wd = wd_by_titles([x['title'] for x in need[i:i + 50]])
        except Exception as e:
            print('  维基数据补取中断:%r' % e, flush=True)
            break
        for x in need[i:i + 50]:
            e = wd.get(x['title'].lower())
            if e:
                x['wd_iata'], x['wd_zh'] = e['iata'], e['zh']
            if x.get('iata') and x.get('wd_iata') and x['iata'] != x['wd_iata']:
                print('  %s 信息框 IATA %s ≠ 维基数据 %s(名册 %s,三者取多数)' % (x['seed']['iata'], x['iata'], x['wd_iata'], x['seed']['iata']), flush=True)
    for x in rows_all:   # 早期取回的中文名还是繁体
        if x.get('zh_name'):
            x['zh_name'] = norm_zh(x['zh_name'])
    rows_all = [x for x in rows_all if x['seed']['title'] in order]   # 名册里已换掉的条目不再保留

    # 3) 条目坐标与中文条目名:缺的一批批补(被限流打断时先落盘,重跑可续)
    need = [x for x in rows_all if not x.get('coord') or not (x.get('zh_name') or x.get('zh_title'))]
    for i in range(0, len(need), 50):
        try:
            pages, go = en_pages(action='query', prop='coordinates|langlinks', lllang='zh',
                                 titles='|'.join(x['title'] for x in need[i:i + 50]), redirects='1')
        except Exception as e:
            print('  坐标 / 中文条目名补取中断:%r' % e, flush=True)
            break
        for x in need[i:i + 50]:
            p = pages.get(go.get(x['title'], x['title'])) or {}
            c = (p.get('coordinates') or [{}])[0]
            if c.get('lat') is not None and c.get('lon') is not None:
                x['coord'] = [c['lat'], c['lon']]
            x['zh_title'] = next((l['title'] for l in p.get('langlinks', []) if l.get('lang') == 'zh'), '')

    # 4) 中文维基百科:中文名与首段简介(简体)
    pending = [x for x in rows_all if not x.get('zh_name') and x.get('zh_title')]
    for n, x in enumerate(pending, 1):
        try:
            s = zh_summary(x['zh_title'])
        except Exception as e:
            print('  中文维基补取中断:%r' % e, flush=True)
            break
        if s:
            x['zh_name'], x['intro'] = s['title'], s['extract']
        print('  中文维基 %d/%d %s %s' % (n, len(pending), x['seed']['iata'], x.get('zh_name') or '(无中文条目)'), flush=True)

    G.dump_json(AP_OUT, {'updated': time.strftime('%Y-%m-%d'), 'airports': rows_all}, indent=1)
    print('已写入 %s,共 %d 座;缺中文名 %d 座,缺坐标 %d 座,缺吞吐量 %d 座' % (
        AP_OUT, len(rows_all), sum(1 for x in rows_all if not (x.get('zh_name') or x.get('wd_zh'))), sum(1 for x in rows_all if not x.get('coord')),
        sum(1 for x in rows_all if not x.get('pax'))))


def cmd_airports_apply(args):
    """
    取数结果写成 data/airports-asia.json——国外机场单独一个文件,飞行足迹 / 成就等只认国内 287 座的模块不受影响。
    每次按取数结果整文件重写(以名册为准);与国内机场 IATA 重名的跳过。
    IATA 由信息框 / 维基数据 / 名册三者取多数(两处都出过错:信息框把玛纳斯写成 BSZ,维基数据还留着廊曼的 BKK、伊斯坦布尔的 ISL)。
    """
    raw = json.load(open(AP_OUT, encoding='utf-8'))
    cn = json.load(open(os.path.join(REPO, 'data', 'airports.json'), encoding='utf-8'))
    have = {(a.get('iata') or a.get('icao') or '').upper() for a in cn['airports']}
    titles = {r['title'] for r in ap_rows()}
    out, problems = [], []
    for x in raw['airports']:
        if x['seed']['title'] not in titles:
            continue   # 名册里已换掉的条目
        s = x['seed']
        votes = [c for c in (x['iata'].upper(), (x.get('wd_iata') or '').upper(), s['iata'].upper()) if c]
        iata = next((c for c in votes if votes.count(c) >= 2), votes[0] if votes else '')
        if not x['coord'] or not x['icao']:
            problems.append('%s 缺坐标或 ICAO,未写入' % iata)
            continue
        if iata in have:
            problems.append('%s 与已有机场重名,跳过' % iata)
            continue
        zh = norm_zh(AP_ZH.get(iata) or x.get('zh_name') or x.get('wd_zh') or '')
        if not zh:
            problems.append('%s 无中文名,未写入' % iata)
            continue
        have.add(iata)
        x = dict(x, **{k: v for k, v in AP_FIX.get(iata, {}).items() if k != 'approx'})
        cn_name = AP_CN.get(iata) or (zh if s['city'] in zh or s['city'] == s['country'] else s['city'] + zh)   # 「城市 + 机场名」
        rec = {
            'iata': iata, 'icao': x['icao'], 'cn': cn_name, 'en': x['title'], 'city': s['city'], 'country': s['country'],
            'subregion': s['subregion'], 'timezone': s['tz'], 'opened': x['opened'], 'elevationM': x['elevationM'],
            'coord': [x['coord'][1], x['coord'][0]],
        }
        if x['pax']:
            rec['paxYear'] = x['paxYear']
            rec['pax'] = x['pax']
            lab = x['paxYearLabel'] or ''
            if lab != str(x['paxYear'] or '') and len(lab) <= 24 and not re.search(r'unless|otherwise', lab, re.I):   # 财年度写法(如 2023–24)保留原文
                rec['paxYearLabel'] = lab
        if x['cargo']:
            rec['cargo'] = x['cargo']
        rec['terminals'], rec['runways'] = [], x['runways']
        rec['facts'] = [lead(norm_zh(x.get('intro')), 160)] if x.get('intro') else []
        approx = [k for k in ('opened', 'elevationM', 'pax', 'cargo', 'runways') if not x.get(k)]
        if 'pax' in rec and not x['paxYear']:
            approx.append('paxYear')
        if len(votes) >= 2 and votes.count(iata) < 2:
            approx.append('iata')   # 信息框 / 维基数据 / 名册各说各的,没有两处一致的
        approx += [k for k in AP_FIX.get(iata, {}).get('approx', []) if k not in approx]
        if approx:
            rec['approx'] = approx
        rec['source'] = x['page']
        out.append(rec)
    data = {'note': AP_NOTE % raw['updated'], 'updated': time.strftime('%Y-%m-%d'), 'airports': out}
    path = os.path.join(REPO, 'data', 'airports-asia.json')
    open(path, 'w', encoding='utf-8', newline='').write(json.dumps(data, ensure_ascii=False, indent=1))
    print('写入 %d 座 → %s;问题 %d 条' % (len(out), path, len(problems)))
    for p_ in problems:
        print('  ', p_)


AP_NOTE = '亚洲其他国家的较大机场(%s 新增):代码 / 通航年份 / 海拔 / 跑道 / 吞吐量取自英文维基百科条目(source 字段),IATA 另与维基数据、名册核对,中文名与简介取自中文维基百科,坐标取自维基百科条目坐标;所属国家 / 城市 / 时区为人工维护的名册。pax 为年旅客吞吐量(万人次)、cargo 为年货邮吞吐量(万吨),统计年份见 paxYear。'


def main():
    p = argparse.ArgumentParser(description='机场资料取数(维基百科)')
    sub = p.add_subparsers(dest='cmd', required=True)
    q = sub.add_parser('airports'); q.add_argument('--limit', type=int, default=0); q.add_argument('--only')
    q.add_argument('--refresh', action='store_true'); q.add_argument('--reparse', action='store_true'); q.set_defaults(fn=cmd_airports)
    q = sub.add_parser('airports-apply'); q.set_defaults(fn=cmd_airports_apply)
    args = p.parse_args()
    args.fn(args)


if __name__ == '__main__':
    main()
