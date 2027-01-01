# -*- coding: utf-8 -*-
"""
wiki_fetch.py — 维基百科 / 维基数据取数的公共部分 + 航司资料取数(P17)
资料来自维基媒体各站:英文维基百科的信息框(代码 / 呼号 / 成立年份 / 枢纽 / 联盟 / LOGO 文件)与机队章节、
中文维基百科(中文名称与首段简介)、维基数据(枢纽机场的 IATA 与中文名)。每条带来源,查不到的字段留空,不在工具里编。
名册(SEED)人工维护:收录哪些航司、所属国家 / 总部城市、是否载旗——这些不靠取数判断。

  python dev/wiki_fetch.py airlines [--limit N] [--only jl,ke] [--refresh]
      取数 → ../_cache/research/al_raw.json(先落盘;已有条目且未加 --refresh 时跳过,重跑只补缺的)
  python dev/wiki_fetch.py airlines-apply [--no-logo]
      取数结果并入 data/airlines.json 与 data/liveries.json 的航司表,LOGO 栅格化下载到 assets/logos/<id>.png
机场的同类工具见 dev/wiki_airports.py(名册、取数与并入;复用本文件的接口与 wikitext 解析)。
"""
import argparse
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guess_photos as G  # noqa: E402  (机型识别正则 TYPE_PAT 与机型排除表)

try:
    import zhconv  # noqa: E402  繁 → 简(中文维基的条目标题是原始写法;pip install zhconv)
except ImportError:
    zhconv = None

EN_API = 'https://en.wikipedia.org/w/api.php'
WD_API = 'https://www.wikidata.org/w/api.php'
ZH_SUMMARY = 'https://zh.wikipedia.org/api/rest_v1/page/summary/'
UA = 'AeroAtlas-atlas-fetch/1.0 (non-commercial hobby project; github Zhu-Zirui/cloud-hangar)'
REPO = G.REPO
OUT = os.path.join(os.path.dirname(REPO), '_cache', 'research', 'al_raw.json')

# ---------------------------------------------------------------- 名册
# (IATA, 英文维基条目名, 国家代码, 国家中文名, 总部城市中文名, 是否载旗)
# IATA 用来生成 id 并与信息框核对;条目名被重定向时以接口返回的实际条目为准
SEED = {
    '东亚': [
        ('JL', 'Japan Airlines', 'JP', '日本', '东京', True), ('BC', 'Skymark Airlines', 'JP', '日本', '东京', False),
        ('MM', 'Peach (airline)', 'JP', '日本', '大阪', False), ('ZG', 'Zipair', 'JP', '日本', '东京', False),
        ('KE', 'Korean Air', 'KR', '韩国', '首尔', True), ('OZ', 'Asiana Airlines', 'KR', '韩国', '首尔', False),
        ('LJ', 'Jin Air', 'KR', '韩国', '首尔', False), ('TW', "T'way Air", 'KR', '韩国', '首尔', False),
        ('7C', 'Jeju Air', 'KR', '韩国', '济州', False), ('BX', 'Air Busan', 'KR', '韩国', '釜山', False),
        ('OM', 'MIAT Mongolian Airlines', 'MN', '蒙古', '乌兰巴托', True),
    ],
    '北亚': [
        ('SU', 'Aeroflot', 'RU', '俄罗斯', '莫斯科', True), ('S7', 'S7 Airlines', 'RU', '俄罗斯', '新西伯利亚', False),
        ('U6', 'Ural Airlines', 'RU', '俄罗斯', '叶卡捷琳堡', False), ('HZ', 'Aurora (airline)', 'RU', '俄罗斯', '符拉迪沃斯托克', False),
    ],
    '东南亚': [
        ('SQ', 'Singapore Airlines', 'SG', '新加坡', '新加坡', True), ('TR', 'Scoot', 'SG', '新加坡', '新加坡', False),
        ('MH', 'Malaysia Airlines', 'MY', '马来西亚', '吉隆坡', True), ('AK', 'AirAsia', 'MY', '马来西亚', '吉隆坡', False),
        ('D7', 'AirAsia X', 'MY', '马来西亚', '吉隆坡', False), ('OD', 'Batik Air Malaysia', 'MY', '马来西亚', '吉隆坡', False),
        ('TG', 'Thai Airways International', 'TH', '泰国', '曼谷', True), ('FD', 'Thai AirAsia', 'TH', '泰国', '曼谷', False),
        ('SL', 'Thai Lion Air', 'TH', '泰国', '曼谷', False), ('PG', 'Bangkok Airways', 'TH', '泰国', '曼谷', False),
        ('VN', 'Vietnam Airlines', 'VN', '越南', '河内', True), ('VJ', 'VietJet Air', 'VN', '越南', '河内', False),
        ('QH', 'Bamboo Airways', 'VN', '越南', '河内', False),
        ('PR', 'Philippine Airlines', 'PH', '菲律宾', '马尼拉', True), ('5J', 'Cebu Pacific', 'PH', '菲律宾', '马尼拉', False),
        ('GA', 'Garuda Indonesia', 'ID', '印度尼西亚', '雅加达', True), ('JT', 'Lion Air', 'ID', '印度尼西亚', '雅加达', False),
        ('QG', 'Citilink', 'ID', '印度尼西亚', '雅加达', False), ('ID', 'Batik Air Indonesia', 'ID', '印度尼西亚', '雅加达', False),
        ('K6', 'Cambodia Angkor Air', 'KH', '柬埔寨', '金边', True), ('QV', 'Lao Airlines', 'LA', '老挝', '万象', True),
        ('8M', 'Myanmar Airways International', 'MM', '缅甸', '仰光', True), ('UB', 'Myanmar National Airlines', 'MM', '缅甸', '仰光', False),
        ('BI', 'Royal Brunei Airlines', 'BN', '文莱', '斯里巴加湾市', True),
    ],
    '南亚': [
        ('AI', 'Air India', 'IN', '印度', '新德里', True), ('6E', 'IndiGo', 'IN', '印度', '古尔冈', False),
        ('SG', 'SpiceJet', 'IN', '印度', '古尔冈', False), ('QP', 'Akasa Air', 'IN', '印度', '孟买', False),
        ('IX', 'Air India Express', 'IN', '印度', '高知', False),
        ('PK', 'Pakistan International Airlines', 'PK', '巴基斯坦', '卡拉奇', True), ('PA', 'AirBlue', 'PK', '巴基斯坦', '伊斯兰堡', False),
        ('BG', 'Biman Bangladesh Airlines', 'BD', '孟加拉国', '达卡', True), ('BS', 'US-Bangla Airlines', 'BD', '孟加拉国', '达卡', False),
        ('UL', 'SriLankan Airlines', 'LK', '斯里兰卡', '科伦坡', True),
        ('RA', 'Nepal Airlines', 'NP', '尼泊尔', '加德满都', True), ('U4', 'Buddha Air', 'NP', '尼泊尔', '加德满都', False),
        ('KB', 'Druk Air', 'BT', '不丹', '帕罗', True), ('Q2', 'Maldivian (airline)', 'MV', '马尔代夫', '马累', True),
    ],
    '中亚': [
        ('KC', 'Air Astana', 'KZ', '哈萨克斯坦', '阿拉木图', True), ('DV', 'SCAT Airlines', 'KZ', '哈萨克斯坦', '奇姆肯特', False),
        ('HY', 'Uzbekistan Airways', 'UZ', '乌兹别克斯坦', '塔什干', True), ('9S', 'Air Samarkand', 'UZ', '乌兹别克斯坦', '撒马尔罕', False),
        ('QH', 'Air Kyrgyzstan', 'KG', '吉尔吉斯斯坦', '比什凯克', True), ('SZ', 'Somon Air', 'TJ', '塔吉克斯坦', '杜尚别', True),
        ('7J', 'Tajik Air', 'TJ', '塔吉克斯坦', '杜尚别', False), ('T5', 'Turkmenistan Airlines', 'TM', '土库曼斯坦', '阿什哈巴德', True),
    ],
    '西亚': [
        ('TK', 'Turkish Airlines', 'TR', '土耳其', '伊斯坦布尔', True), ('PC', 'Pegasus Airlines', 'TR', '土耳其', '伊斯坦布尔', False),
        ('EK', 'Emirates (airline)', 'AE', '阿联酋', '迪拜', True), ('EY', 'Etihad Airways', 'AE', '阿联酋', '阿布扎比', True),
        ('FZ', 'Flydubai', 'AE', '阿联酋', '迪拜', False), ('G9', 'Air Arabia', 'AE', '阿联酋', '沙迦', False),
        ('QR', 'Qatar Airways', 'QA', '卡塔尔', '多哈', True), ('SV', 'Saudia', 'SA', '沙特阿拉伯', '吉达', True),
        ('XY', 'Flynas', 'SA', '沙特阿拉伯', '利雅得', False), ('RX', 'Riyadh Air', 'SA', '沙特阿拉伯', '利雅得', False),
        ('WY', 'Oman Air', 'OM', '阿曼', '马斯喀特', True), ('OV', 'SalamAir', 'OM', '阿曼', '马斯喀特', False),
        ('KU', 'Kuwait Airways', 'KW', '科威特', '科威特城', True), ('J9', 'Jazeera Airways', 'KW', '科威特', '科威特城', False),
        ('GF', 'Gulf Air', 'BH', '巴林', '穆哈拉格', True), ('LY', 'El Al', 'IL', '以色列', '特拉维夫', True),
        ('IZ', 'Arkia', 'IL', '以色列', '特拉维夫', False), ('RJ', 'Royal Jordanian', 'JO', '约旦', '安曼', True),
        ('ME', 'Middle East Airlines', 'LB', '黎巴嫩', '贝鲁特', True), ('IR', 'Iran Air', 'IR', '伊朗', '德黑兰', True),
        ('W5', 'Mahan Air', 'IR', '伊朗', '德黑兰', False), ('A9', 'Georgian Airways', 'GE', '格鲁吉亚', '第比利斯', True),
        ('J2', 'Azerbaijan Airlines', 'AZ', '阿塞拜疆', '巴库', True), ('IA', 'Iraqi Airways', 'IQ', '伊拉克', '巴格达', True),
    ],
}
SEED_OTHER = {   # 亚洲之外:同一字段结构
    '欧洲': [
        ('LH', 'Lufthansa', 'DE', '德国', '科隆', True), ('KL', 'KLM', 'NL', '荷兰', '阿姆斯特丹', True),
        ('IB', 'Iberia (airline)', 'ES', '西班牙', '马德里', True), ('AZ', 'ITA Airways', 'IT', '意大利', '罗马', True),
        ('LX', 'Swiss International Air Lines', 'CH', '瑞士', '巴塞尔', True), ('OS', 'Austrian Airlines', 'AT', '奥地利', '维也纳', True),
        ('SN', 'Brussels Airlines', 'BE', '比利时', '布鲁塞尔', True), ('AY', 'Finnair', 'FI', '芬兰', '万塔', True),
        ('SK', 'SAS Airlines', 'SE', '瑞典', '斯德哥尔摩', True), ('LO', 'LOT Polish Airlines', 'PL', '波兰', '华沙', True),
        ('TP', 'TAP Air Portugal', 'PT', '葡萄牙', '里斯本', True), ('A3', 'Aegean Airlines', 'GR', '希腊', '雅典', True),
        ('U2', 'EasyJet', 'GB', '英国', '卢顿', False), ('FR', 'Ryanair', 'IE', '爱尔兰', '都柏林', False),
        ('W6', 'Wizz Air', 'HU', '匈牙利', '布达佩斯', False), ('DY', 'Norwegian Air Shuttle', 'NO', '挪威', '贝鲁姆', False),
        ('JU', 'Air Serbia', 'RS', '塞尔维亚', '贝尔格莱德', True), ('FI', 'Icelandair', 'IS', '冰岛', '凯夫拉维克', True),
        ('VY', 'Vueling', 'ES', '西班牙', '巴塞罗那', False), ('VS', 'Virgin Atlantic', 'GB', '英国', '克劳利', False),
        ('BT', 'Air Baltic', 'LV', '拉脱维亚', '里加', True),
    ],
    '北美': [
        ('AA', 'American Airlines', 'US', '美国', '达拉斯', False), ('DL', 'Delta Air Lines', 'US', '美国', '亚特兰大', False),
        ('AS', 'Alaska Airlines', 'US', '美国', '西雅图', False), ('WN', 'Southwest Airlines', 'US', '美国', '达拉斯', False),
        ('B6', 'JetBlue', 'US', '美国', '纽约', False), ('AC', 'Air Canada', 'CA', '加拿大', '蒙特利尔', True),
        ('WS', 'WestJet', 'CA', '加拿大', '卡尔加里', False), ('HA', 'Hawaiian Airlines', 'US', '美国', '檀香山', False),
        ('PD', 'Porter Airlines', 'CA', '加拿大', '多伦多', False),
    ],
    '拉美': [
        ('LA', 'LATAM Chile', 'CL', '智利', '圣地亚哥', False), ('G3', 'Gol Transportes Aéreos', 'BR', '巴西', '里约热内卢', False),
        ('AV', 'Avianca', 'CO', '哥伦比亚', '波哥大', True), ('CM', 'Copa Airlines', 'PA', '巴拿马', '巴拿马城', True),
        ('AM', 'Aeroméxico', 'MX', '墨西哥', '墨西哥城', True), ('Y4', 'Volaris', 'MX', '墨西哥', '墨西哥城', False),
        ('AR', 'Aerolíneas Argentinas', 'AR', '阿根廷', '布宜诺斯艾利斯', True),
    ],
    '非洲': [
        ('MS', 'EgyptAir', 'EG', '埃及', '开罗', True), ('ET', 'Ethiopian Airlines', 'ET', '埃塞俄比亚', '亚的斯亚贝巴', True),
        ('KQ', 'Kenya Airways', 'KE', '肯尼亚', '内罗毕', True), ('SA', 'South African Airways', 'ZA', '南非', '约翰内斯堡', True),
        ('AT', 'Royal Air Maroc', 'MA', '摩洛哥', '卡萨布兰卡', True), ('WB', 'RwandAir', 'RW', '卢旺达', '基加利', True),
        ('AH', 'Air Algérie', 'DZ', '阿尔及利亚', '阿尔及尔', True), ('TU', 'Tunisair', 'TN', '突尼斯', '突尼斯城', True),
    ],
    '大洋洲': [
        ('QF', 'Qantas', 'AU', '澳大利亚', '悉尼', True), ('VA', 'Virgin Australia', 'AU', '澳大利亚', '布里斯班', False),
        ('JQ', 'Jetstar', 'AU', '澳大利亚', '墨尔本', False), ('NZ', 'Air New Zealand', 'NZ', '新西兰', '奥克兰', True),
        ('FJ', 'Fiji Airways', 'FJ', '斐济', '楠迪', True),
    ],
}
# 常用枢纽机场的中文名短写(与国内数据「城市 + 机场名」同一习惯);没列的用维基数据的中文名
HUB_ZH = {
    'HND': '东京羽田', 'NRT': '东京成田', 'KIX': '大阪关西', 'ICN': '首尔仁川', 'GMP': '首尔金浦', 'PUS': '釜山金海',
    'SIN': '新加坡樟宜', 'KUL': '吉隆坡国际', 'BKK': '曼谷素万那普', 'DMK': '曼谷廊曼', 'HAN': '河内内排', 'SGN': '胡志明市新山一',
    'MNL': '马尼拉尼诺伊·阿基诺', 'CGK': '雅加达苏加诺-哈达', 'DPS': '巴厘岛登巴萨', 'PNH': '金边国际机场',
    'VTE': '万象瓦岱', 'RGN': '仰光国际机场', 'BWN': '文莱国际机场', 'DEL': '德里英迪拉·甘地', 'BOM': '孟买贾特拉帕蒂·希瓦吉',
    'BLR': '班加罗尔坎佩戈达', 'MAA': '金奈', 'HYD': '海得拉巴', 'CCU': '加尔各答', 'COK': '科钦', 'LHE': '拉合尔',
    'ISB': '伊斯兰堡', 'DAC': '达卡沙阿贾拉勒', 'CGP': '吉大港', 'CMB': '科伦坡班达拉奈克', 'KTM': '加德满都特里布万',
    'PBH': '帕罗机场', 'MLE': '马累韦拉纳', 'ALA': '阿拉木图国际机场', 'NQZ': '阿斯塔纳纳扎尔巴耶夫', 'TAS': '塔什干国际机场',
    'SKD': '撒马尔罕国际机场', 'FRU': '比什凯克玛纳斯', 'DYU': '杜尚别国际机场', 'ASB': '阿什哈巴德国际机场',
    'IST': '伊斯坦布尔机场', 'SAW': '伊斯坦布尔萨比哈·格克琴', 'DXB': '迪拜国际', 'AUH': '阿布扎比国际机场',
    'SHJ': '沙迦国际机场', 'DOH': '多哈哈马德国际', 'JED': '吉达阿卜杜勒-阿齐兹国王', 'RUH': '利雅得哈立德国王',
    'MCT': '马斯喀特国际机场', 'KWI': '科威特国际机场', 'BAH': '巴林国际机场', 'TLV': '特拉维夫本-古里安',
    'AMM': '安曼阿丽亚王后', 'BEY': '贝鲁特拉菲克·哈里里', 'IKA': '德黑兰伊玛目霍梅尼', 'THR': '德黑兰梅赫拉巴德',
    'TBS': '第比利斯国际机场', 'GYD': '巴库盖达尔·阿利耶夫', 'BGW': '巴格达国际机场',
    'SVO': '莫斯科谢列梅捷沃', 'VKO': '莫斯科伏努科沃', 'DME': '莫斯科多莫杰多沃', 'OVB': '新西伯利亚托尔马切沃',
    'SVX': '叶卡捷琳堡科尔佐沃', 'VVO': '符拉迪沃斯托克克涅维奇', 'LED': '圣彼得堡普尔科沃', 'KJA': '克拉斯诺亚尔斯克',
    'ULN': '乌兰巴托成吉思汗',
}
ZH_NAME = {   # 中文维基没有条目时的中文名,键为名册里的 IATA
    'UB': '缅甸国家航空', 'QP': '阿卡萨航空', 'OV': '萨拉姆航空', 'LA': '南美航空',
}
FIX = {   # 取数结果缺失或与已知事实不符时的人工修正,键为名册里的 IATA(小写);没有把握的不填,留给页面标「待核实」
    'fr': {'iata': 'FR', 'icao': 'RYR', 'callsign': 'RYANAIR'},            # 条目信息框没写代码
    'pd': {'iata': 'PD', 'icao': 'PCA', 'callsign': 'PORTER'},            # 信息框把两家关联公司的代码混在一起
    'ha': {'iata': 'HA'},                                                  # 并入阿拉斯加航空后条目改用 AS,品牌仍用 HA
    'dy': {'fleet': ['b738']}, 'la': {'fleet': ['b788', 'b789', 'b77w', 'a359', 'a320', 'a321', 'a20n', 'a21n']},
}
RETAG = {   # 原有 5 家「国际」航司按新口径归类:(region, subregion, 国家, 英文名, 是否载旗)
    'ana': ('亚洲', '东亚', '日本', 'All Nippon Airways', True), 'afr': ('欧洲', '', '法国', 'Air France', True),
    'baw': ('欧洲', '', '英国', 'British Airways', True), 'ual': ('北美', '', '美国', 'United Airlines', False),
    'fx': ('北美', '', '美国', 'FedEx Express', False),
}
FLEET_EXCL = {'a321': r'|xlr|(?<![a-z])lr\b'}   # A321LR / XLR 都是 neo 型号
G1 = ['id', 'region', 'subregion', 'country', 'flagCarrier', 'iata', 'icao', 'callsign', 'callsignZh']
G2 = ['founded', 'base', 'alliance']


def region_of(iso2):
    """国家代码 → (region, subregion)。亚洲六个分区之外的地区 subregion 为空"""
    for name, code in (('东亚', 'JP KR MN TW HK MO'), ('东南亚', 'SG MY TH VN PH ID KH LA MM BN TL'),
                       ('北亚', 'RU'), ('中亚', 'KZ UZ KG TJ TM'), ('西亚', 'TR AE QA SA OM KW BH IL JO LB IR GE AM AZ IQ YE SY'),
                       ('南亚', 'IN PK BD LK NP BT MV AF')):
        if iso2 in code.split():
            return '亚洲', name
    if iso2 in 'MX BR CO PA AR CL PE EC UY PY BO VE CR GT DO CU'.split():
        return '拉美', ''
    if iso2 in 'US CA'.split():
        return '北美', ''
    if iso2 in 'AU NZ FJ'.split():
        return '大洋洲', ''
    if iso2 in 'MA DZ TN EG LY ET KE ZA RW GH NG SN MU SC'.split():
        return '非洲', ''
    return '欧洲', ''


def seed_rows():
    for sub, rows in SEED.items():
        for r in rows:
            yield dict(zip(('iata', 'title', 'iso2', 'country', 'city', 'flag'), r), subregion=sub, region='亚洲')
    for reg, rows in SEED_OTHER.items():
        for r in rows:
            yield dict(zip(('iata', 'title', 'iso2', 'country', 'city', 'flag'), r), subregion='', region=reg)


# ---------------------------------------------------------------- 接口
def http_json(url, params=None, headers=None, tries=12):
    """GET 取 JSON:限流(429)/ maxlag 按 Retry-After 退避;结果里带 error 时报错,不当成空结果;404 返回 None"""
    if params:
        url += ('&' if '?' in url else '?') + urllib.parse.urlencode(params)
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.loads(r.read().decode('utf-8'))
            err = (data.get('error') or {}).get('code', '') if isinstance(data, dict) else ''
            if 'busy' in err or err in ('ratelimited', 'maxlag'):
                time.sleep(15 + 10 * i)
                continue
            if err:
                raise RuntimeError('接口报错:' + json.dumps(data['error'], ensure_ascii=False)[:200])
            time.sleep(0.8)
            return data
        except RuntimeError:
            raise
        except urllib.error.HTTPError as e:
            last = e
            if e.code == 404:
                return None
            time.sleep(max(int(e.headers.get('Retry-After') or 0), 15) + 10 * i)
        except Exception as e:  # 偶发超时 / 连接被重置
            last = e
            time.sleep(4 + 4 * i)
    raise last


def en_api(**params):
    return http_json(EN_API, dict(params, format='json', formatversion='2'))


def en_pages(**params):
    """action=query 并跟随 continue 游标翻页:返回 (按标题合并的页面对象, 规范化 / 重定向映射)。
    响应过大时接口只返回一部分页面的部分字段,不跟着翻页就会漏(多页同查 wikitext 时尤其明显)"""
    pages, go, cont = {}, {}, {}
    for _ in range(30):
        d = en_api(**dict(params, **cont))
        q = d.get('query', {})
        for k in ('normalized', 'redirects'):
            go.update({r_['from']: r_['to'] for r_ in q.get(k) or []})
        for p in q.get('pages', []):
            pages[p['title']] = {**pages.get(p['title'], {}), **p}
        cont = d.get('continue') or {}
        if not cont:
            break
    return pages, go


def wd_entities(ids):
    """维基数据:一批条目 → {QID: {zh: 中文名(简体优先), iata}}(P238 = 机场 IATA)"""
    out = {}
    for i in range(0, len(ids), 50):
        d = http_json(WD_API, {'action': 'wbgetentities', 'ids': '|'.join(ids[i:i + 50]), 'format': 'json',
                               'props': 'labels|claims', 'languages': 'zh-hans|zh-cn|zh-hant|zh|en'})
        for qid, ent in (d.get('entities') or {}).items():
            labels = ent.get('labels') or {}
            iata = ''
            for c in (ent.get('claims') or {}).get('P238', []):
                v = ((c.get('mainsnak') or {}).get('datavalue') or {}).get('value')
                if v:
                    iata = v
            out[qid] = {'zh': next((labels[c]['value'] for c in ('zh-hans', 'zh-cn', 'zh', 'zh-hant', 'en') if labels.get(c)), ''), 'iata': iata}
    return out


def norm_zh(text):
    """中文维基取回的名称 / 正文 → 简体,标点改半角(与站内数据同一习惯)"""
    if zhconv:
        text = zhconv.convert(text or '', 'zh-cn')
    for a, b in zip('，；（）：！？', ',;():!?'):
        text = text.replace(a, b)
    return text


def zh_summary(title):
    """中文维基百科摘要:{title, description, extract} 或 None(无此条目)。正文按 zh-cn 变体取;标题是原始写法,另行转简体"""
    d = http_json(ZH_SUMMARY + urllib.parse.quote(title.replace(' ', '_'), safe=''), headers={'Accept-Language': 'zh-cn'})
    if not d or d.get('type') != 'standard':
        return None
    return {'title': d.get('title') or title, 'description': d.get('description') or '', 'extract': d.get('extract') or ''}


# ---------------------------------------------------------------- wikitext 解析
def template_params(text, start):
    """
    解析 text[start] 处的一个 {{模板}},返回各段原文(第一段是模板名)。
    跨嵌套的 {{ }} 与 [[ ]] 时内层的 | 与 = 不算分隔符(信息框里枢纽、机队都是嵌套模板和内链)。
    """
    i, parts, buf = start + 2, [], []
    depth_t = depth_l = 0
    while i < len(text):
        if text.startswith('{{', i):
            depth_t += 1; buf.append('{{'); i += 2
        elif text.startswith('}}', i):
            if depth_t == 0:
                parts.append(''.join(buf))
                return parts
            depth_t -= 1; buf.append('}}'); i += 2
        elif text.startswith('[[', i):
            depth_l += 1; buf.append('[['); i += 2
        elif text.startswith(']]', i):
            depth_l = max(0, depth_l - 1); buf.append(']]'); i += 2
        elif text[i] == '|' and depth_t == 0 and depth_l == 0:
            parts.append(''.join(buf)); buf = []; i += 1
        else:
            buf.append(text[i]); i += 1
    raise ValueError('模板未闭合')


def infobox(wikitext, name):
    """条目里第一个 {{Infobox <name>}} 的参数(dict,键小写);没有返回 {}"""
    m = re.search(r'\{\{\s*Infobox\s+' + name + r'\b', wikitext, re.I)
    if not m:
        return {}
    fields = {}
    for p in template_params(wikitext, m.start())[1:]:
        k, sep, v = p.partition('=')
        if sep and re.fullmatch(r'\s*[A-Za-z0-9_\- ]+\s*', k):
            fields[k.strip().lower()] = v.strip()
    return fields


def clean(v):
    """wikitext 片段 → 纯文本:链接取显示文字,模板取最后一个位置参数,去掉引用与格式标记"""
    v = re.sub(r'<ref[^>]*/>', '', v or '', flags=re.I)
    v = re.sub(r'<ref[^>]*>.*?</ref>', '', v, flags=re.I | re.S)
    v = re.sub(r'<!--.*?-->', '', v, flags=re.S)
    v = re.sub(r'\[\[(?:File|Image):[^\]]*\]\]', '', v, flags=re.I)
    for _ in range(6):
        if '{{' not in v:
            break
        v = re.sub(r'\{\{[^{}]*\}\}', _tpl_text, v, flags=re.S)
    v = re.sub(r'\[\[([^\]|]*)\|([^\]]*)\]\]', r'\2', v)
    v = re.sub(r'\[\[([^\]|]*)\]\]', lambda m: re.sub(r'^[^:]*:', '', m.group(1)).split('#')[0], v)
    v = re.sub(r"''+", '', v)
    v = re.sub(r'<[^>]+>', '', v)
    v = re.sub(r'&nbsp;?', ' ', v)
    return re.sub(r'\s+', ' ', v).strip(' ,;')


def _tpl_text(m):
    """模板 → 文本:去掉「键=值」的具名参数,取最后一个位置参数(lang / nowrap / start date 等都是这个形态)"""
    args, depth, buf = [], 0, []
    for ch in m.group(0)[2:-2]:
        if ch == '[':
            depth += 1
        elif ch == ']':
            depth -= 1
        if ch == '|' and depth == 0:
            args.append(''.join(buf)); buf = []
        else:
            buf.append(ch)
    args.append(''.join(buf))
    pos = [a for a in args[1:] if not re.match(r'\s*[A-Za-z0-9_\- ]+\s*=', a)]
    return pos[-1] if pos else ''


def first_int(v):
    m = re.search(r'\d[\d,]*', v or '')
    return int(m.group(0).replace(',', '')) if m else None


def file_of(v):
    """信息框的 LOGO 字段 → 文件名(可能是 [[File:xxx.svg|200px]] 内链、带 {{infobox logo}} 等附加模板,也可能只是文件名)"""
    m = re.search(r'\[\[\s*(?:File|Image):([^|\]]+)', v or '', re.I)
    return re.sub(r'^(?:File|Image):\s*', '', (m.group(1) if m else clean(re.split(r'\{\{|<', v or '')[0])), flags=re.I).strip()


def year_of(v):
    """日期字段 → 年份:去掉引用后取第一个四位年份({{start date and age|1951|8|1}} 这种写法也能认)"""
    m = re.search(r'\b(1[89]\d\d|20\d\d)\b', re.sub(r'<ref[^>]*>.*?</ref>', '', v or '', flags=re.S | re.I))
    return int(m.group(1)) if m else None


def links_of(raw):
    """原始 wikitext 片段里的内链目标(去区间)"""
    return [t.split('|')[0].split('#')[0].strip() for t in re.findall(r'\[\[([^\]]+)\]\]', raw or '')]


FLEET_HEAD = r'\n==\s*(?:Current\s+)?fleet\s*==\s*\n(.*?)(?=\n==[^=]|\Z)'


def fleet_types(wikitext):
    """
    机队正文里出现的本图鉴机型。只看「Fleet」/「Current fleet」二级标题到下一个二级标题之间、
    「历史 / 退役」小节之前的表格行与列表项(叙述段落和图片说明里常提历史机型与订单,不算);
    命中处前后 ±30 字里有相近型号字样的那次命中不算(如 A320neo 之于 A320、737-900 之于 737-800)。
    """
    out = []
    for m in re.finditer(FLEET_HEAD, wikitext, re.S | re.I):
        body = re.split(r'\n===+[^=\n]*(?:Historical|Former|Retired|Past)[^=\n]*===+', m.group(1), flags=re.I)[0]
        body = '\n'.join(ln for ln in body.split('\n') if ln.lstrip()[:1] in ('|', '*', '#', '{'))
        for tid, pat in G.TYPE_PAT.items():
            excl = re.compile(G.CAT_EXCL.get(tid, r'(?!x)x') + FLEET_EXCL.get(tid, ''), re.I)
            ok = [mm for mm in re.finditer(pat, body, re.I)
                  if not excl.search(body[max(0, mm.start() - 30):mm.end() + 30]) and not orders_only(body, mm.end())]
            if tid not in out and ok:
                out.append(tid)
    return out


def orders_only(body, pos):
    """
    机队表里机型之后的第一格是「— / 0」→ 只有订单、没有现役,不算。
    表头写法不一,这里只认同一行里 || 之后、或紧接着以 | 起头的几行里的第一格;认不出一律按现役处理。
    """
    line, _, rest = body[pos:].partition('\n')
    cells = [c for c in line.split('||')[1:] if c.strip()] + [ln.lstrip()[1:] for ln in rest.split('\n')[:5] if ln.lstrip()[:1] == '|']
    for x in cells:
        x = re.sub(r'^[\w-]+="[^"]*"(?:\s+[\w-]+="[^"]*")*\s*\|', '', x.strip())
        c = clean(x)
        if not c:
            continue
        if re.fullmatch(r'[\d,]+', c):
            return int(c.replace(',', '')) == 0
        return bool(re.fullmatch(r'(?:&[a-z]+;?|[—–\-])+', c))
    return False


def fleet_refs(wikitext):
    """机队章节里指向独立机队条目的引用({{excerpt|Japan Airlines fleet}} / {{Main|…fleet}})"""
    return [t.strip() for m in re.finditer(FLEET_HEAD, wikitext, re.S | re.I)
            for t in re.findall(r'\{\{\s*(?:excerpt|Main(?: article)?|See ?also)\s*\|\s*([^|}]+)', m.group(1), re.I) if 'fleet' in t.lower()]


def lead(text, limit=240):
    """简介:按句取,总长不超过 limit;单句过长时截断加省略号"""
    out = ''
    for sent in re.split(r'(?<=[。])', text or ''):
        if not sent or (out and len(out) + len(sent) > limit):
            break
        out += sent
    return out if len(out) <= limit else out[:limit - 1] + '…'


def parse_airline(text):
    """信息框字段 → 取数结果"""
    f = infobox(text, 'airline')
    alliance = clean(f.get('alliance', '')).lower()
    return {
        'iata': clean(f.get('iata', '')).upper()[:2], 'icao': clean(f.get('icao', '')).upper()[:3],
        'callsign': clean(f.get('callsign', '')),
        'founded': year_of(f.get('founded', '')) or year_of(f.get('commenced_operations', '')),
        'alliance': '星空联盟' if 'star alliance' in alliance else '天合联盟' if 'skyteam' in alliance else '寰宇一家' if 'oneworld' in alliance else '',
        'hubs_raw': [f[k] for k in ('hubs', 'secondary_hubs', 'focus_cities', 'bases', 'operating_bases') if f.get(k)],   # 低成本航司常只写「基地 / 重点城市」
        'fleet_size': first_int(clean(f.get('fleet_size', ''))), 'destinations': first_int(clean(f.get('destinations', ''))),
        'hq_en': clean(f.get('headquarters', '')), 'logo': file_of(f.get('logo', '')) or file_of(f.get('image', '')),
        'fleet': fleet_types(text), 'fleet_refs': fleet_refs(text),
    }


# ---------------------------------------------------------------- 取数
def load_raw():
    if os.path.exists(OUT):
        return json.load(open(OUT, encoding='utf-8'))
    return {'updated': '', 'airlines': []}


def cmd_airlines(args):
    """
    增量取数:正文只取名册里没有的(或没有枢纽、还没查过「基地」字段的)条目;
    中文条目名、独立机队条目、枢纽机场、中文摘要都只补缺的。接口返回过大时会分批,一律跟随 continue 游标翻页。
    """
    rows = list(seed_rows())
    if args.only:
        want = {x.strip().lower() for x in args.only.split(',')}
        rows = [r for r in rows if r['iata'].lower() in want]
    if args.limit:
        rows = rows[:args.limit]
    raw = load_raw()
    have = {x['seed']['title']: x for x in raw['airlines']}
    todo = [r for r in rows if args.refresh or r['title'] not in have
            or (not have[r['title']].get('hubs') and not have[r['title']].get('focus_done'))]
    print('名册 %d 家,其中待取正文 %d 家' % (len(rows), len(todo)), flush=True)

    # 1) 英文维基百科:整页 wikitext,20 家一批
    for i in range(0, len(todo), 20):
        batch = todo[i:i + 20]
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
            row = dict(seed=r, title=title, page='https://en.wikipedia.org/wiki/' + title.replace(' ', '_'), zh_title='', focus_done=True)
            row.update(parse_airline(p['revisions'][0]['slots']['main']['content']))
            have[r['title']] = row
        print('  英文维基正文 %d/%d' % (min(i + 20, len(todo)), len(todo)), flush=True)
    order = {r['title']: n for n, r in enumerate(seed_rows())}
    rows_all = sorted(have.values(), key=lambda x: order.get(x['seed']['title'], 999))

    # 2) 机队写在独立条目里的({{excerpt|X fleet}} / {{Main|X fleet}}):结果缓存,没查过的才查
    ref_fleet = raw.setdefault('fleetcache', {})
    refs = [t for t in sorted({t for x in rows_all if x.get('fleet_refs') for t in x['fleet_refs']}) if t not in ref_fleet]
    for i in range(0, len(refs), 20):
        pages, go = en_pages(action='query', prop='revisions', rvprop='content', rvslots='main',
                             titles='|'.join(refs[i:i + 20]), redirects='1')
        for t in refs[i:i + 20]:
            p = pages.get(go.get(t, t)) or {}
            ref_fleet[t] = fleet_types(p['revisions'][0]['slots']['main']['content']) if p.get('revisions') else []
    for x in rows_all:
        if x.get('fleet_refs'):
            x['fleet'] = list(dict.fromkeys(x['fleet'] + [t for r in x.pop('fleet_refs') for t in ref_fleet.get(r, [])]))
    print('  独立机队条目共 %d 个' % len(ref_fleet), flush=True)

    # 3) 中文条目名:缺的一批批补(与正文分开查,免得响应过大被分批截断)
    need = [x for x in rows_all if not x.get('zh_name')]
    for i in range(0, len(need), 50):
        pages, go = en_pages(action='query', prop='langlinks', lllang='zh',
                             titles='|'.join(x['title'] for x in need[i:i + 50]), redirects='1')
        for x in need[i:i + 50]:
            p = pages.get(go.get(x['title'], x['title'])) or {}
            x['zh_title'] = next((l['title'] for l in p.get('langlinks', []) if l.get('lang') == 'zh'), '')

    # 4) 枢纽机场:内链目标 → 维基数据条目 → IATA 与中文名(结果缓存,已解析过的不再查)
    targets = {}
    for x in rows_all:
        for h in x.get('hubs_raw', []):
            for t in links_of(h):
                if ':' not in t:
                    targets.setdefault(t, None)
    hub = raw.setdefault('hubcache', {})
    tl = [t for t in targets if t not in hub]
    for i in range(0, len(tl), 50):
        pages, go = en_pages(action='query', prop='pageprops', ppprop='wikibase_item',
                             titles='|'.join(tl[i:i + 50]), redirects='1')
        for t in tl[i:i + 50]:
            targets[t] = ((pages.get(go.get(t, t)) or {}).get('pageprops') or {}).get('wikibase_item')
    ents = wd_entities([x for x in targets.values() if x])
    for t in tl:
        e = ents.get(targets.get(t))
        hub[t] = [e['iata'], HUB_ZH.get(e['iata']) or norm_zh(e['zh'])] if e and e['iata'] else None
    for x in rows_all:
        hubs = []
        for h in x.get('hubs_raw', []):
            for t in links_of(h):
                hit = hub.get(t)
                if hit and hit[0] not in [y[0] for y in hubs]:
                    hubs.append(hit)
        if hubs or not x.get('hubs'):
            x['hubs'] = hubs[:4]
    print('  枢纽机场:已解析 %d 个条目' % sum(1 for v in hub.values() if v), flush=True)

    # 5) 中文维基百科:中文名与首段简介(简体)
    pending = [x for x in rows_all if not x.get('zh_name') and x.get('zh_title')]
    for n, x in enumerate(pending, 1):
        try:
            s = zh_summary(x['zh_title'])
        except Exception as e:   # 被限流打断:已取到的照样落盘,重跑可续
            print('  中文维基补取中断:%r' % e, flush=True)
            break
        if s:
            x['zh_name'], x['intro'] = s['title'], s['extract']
        print('  中文维基 %d/%d %-3s %s' % (n, len(pending), x['seed']['iata'], x.get('zh_name') or '(无中文条目)'), flush=True)

    G.dump_json(OUT, {'updated': time.strftime('%Y-%m-%d'), 'hubcache': hub, 'fleetcache': ref_fleet, 'airlines': rows_all}, indent=1)
    print('已写入 %s,共 %d 家;缺中文名 %d 家,缺枢纽 %d 家' % (
        OUT, len(rows_all), sum(1 for x in rows_all if not x.get('zh_name')), sum(1 for x in rows_all if not x.get('hubs'))))


NONFREE_LOGO = {}   # 取自英文维基本地文件的 LOGO(非自由商标图):{文件名: 源文件名},供来源说明使用


def logo_url(fname):
    """
    LOGO 文件 → 500px 缩略图地址与是否非自由文件。先查维基共享资源(自由文件),没有再查英文维基本地文件
    (多为 {{Non-free logo}} 商标图,仅作识别用途);两处都没有返回 ('', False)。
    """
    title = 'File:' + file_of(fname).replace('_', ' ')
    for host, nonfree in (('https://commons.wikimedia.org', False), ('https://en.wikipedia.org', True)):
        try:
            d = http_json(host + '/w/api.php', {'action': 'query', 'titles': title, 'prop': 'imageinfo', 'iiprop': 'url|size',
                                                 'iiurlwidth': 500, 'redirects': 1, 'format': 'json', 'formatversion': '2'})
        except Exception as e:
            print('  LOGO 查询失败 %s:%s' % (fname[:40], repr(e)[:80]), flush=True)
            continue
        for p in (d.get('query') or {}).get('pages', []):
            ii = (p.get('imageinfo') or [{}])[0]
            if not p.get('missing') and ii.get('thumburl'):
                return ii['thumburl'], nonfree
    return '', False


def fetch_logo(fname, dest):
    """LOGO 文件(SVG / PNG 等)→ 透明底 PNG:按接口给的缩略图地址栅格化,裁掉透明边与白边,高度压到 128px 以内"""
    url, nonfree = logo_url(fname)
    if not url:
        return ''
    try:
        im = Image.open(io.BytesIO(G.fetch(url)))
        im.load()
        if im.mode not in ('RGBA', 'LA'):
            im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        px = bg.load()
        w, h = bg.size
        box = [w, h, 0, 0]
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a > 16 and (r < 236 or g < 236 or b < 236):
                    box = [min(box[0], x), min(box[1], y), max(box[2], x), max(box[3], y)]
        if box[2] <= box[0] or box[3] <= box[1]:
            return ''
        box = (max(0, box[0] - 4), max(0, box[1] - 4), min(w, box[2] + 5), min(h, box[3] + 5))
        out = im.crop(box)
        if out.height > 128:
            out = out.resize((max(1, round(out.width * 128 / out.height)), 128), Image.LANCZOS)
        out.save(dest, 'PNG', optimize=True)
        if nonfree:
            NONFREE_LOGO[os.path.basename(dest)] = file_of(fname)
        time.sleep(0.6)
        return 'assets/logos/' + os.path.basename(dest)
    except Exception as e:
        print('  LOGO 取不到 %s:%s' % (fname[:50], repr(e)[:90]), flush=True)
        return ''


def logo_color(path):
    """LOGO 里出现最多的有彩度的颜色作为品牌色"""
    counts = {}
    for r, g, b, a in Image.open(path).convert('RGBA').getdata():
        if a > 160 and max(r, g, b) - min(r, g, b) > 40 and max(r, g, b) < 245:
            k = (r // 24, g // 24, b // 24)
            counts[k] = counts.get(k, 0) + 1
    if not counts:
        return ''
    r, g, b = max(counts, key=counts.get)
    return '#%02X%02X%02X' % (min(255, r * 24 + 12), min(255, g * 24 + 12), min(255, b * 24 + 12))


def _kv(k, v):
    return '%s: %s' % (json.dumps(k, ensure_ascii=False), json.dumps(v, ensure_ascii=False))


def dump_airlines(data):
    """data/airlines.json 的紧凑排版全文:标识 / 代码一组一行,成立 / 基地 / 联盟一行,数组内联,其余字段各占一行"""
    out = ['{'] + ['  ' + _kv(k, data[k]) + ',' for k in data if k != 'airlines']
    out.append('  "airlines": [')
    rows = data['airlines']
    for n, a in enumerate(rows):
        lines = ['      ' + ', '.join(_kv(k, a[k]) for k in G1 + G2 if k in a)]
        lines += ['      ' + _kv(k, v) for k, v in a.items() if k not in G1 and k not in G2]
        out.append('    {')
        out += [ln + (',' if m < len(lines) - 1 else '') for m, ln in enumerate(lines)]
        out.append('    }' + (',' if n < len(rows) - 1 else ''))
    return '\n'.join(out + ['  ]', '}', ''])


def dump_json_like(path, obj):
    """按原文件的缩进与换行风格写回(避免整文件 diff)"""
    raw = open(path, encoding='utf-8').read()
    m = re.search(r'\n( +)"', raw)
    nl = '\r\n' if '\r\n' in raw else '\n'
    text = json.dumps(obj, ensure_ascii=False, indent=len(m.group(1)) if m else 2)
    open(path, 'w', encoding='utf-8', newline='').write(text.replace('\n', nl) + nl)


def cmd_airlines_apply(args):
    """
    取数结果并入数据文件。代码 / 呼号 / 成立年份 / 枢纽 / 联盟 / 机队来自英文维基百科,名称与简介来自中文维基百科,
    国家 / 总部城市 / 是否载旗来自名册;名册与信息框的 IATA 不一致、代码缺失、成立年份查不到的列入 approx。
    幂等:已按 source 并入过的条目再次运行时跳过。
    """
    global Image
    from PIL import Image
    raw = load_raw()
    ap = os.path.join(REPO, 'data', 'airlines.json')
    data = json.load(open(ap, encoding='utf-8'))
    lp = os.path.join(REPO, 'data', 'liveries.json')
    liv = json.load(open(lp, encoding='utf-8'))
    for a in data['airlines']:
        if a['id'] in RETAG:
            a['region'], a['subregion'], a['country'], a['en'], a['flagCarrier'] = RETAG[a['id']]
    ids = {a['id'] for a in data['airlines']}
    sources = {a.get('source') for a in data['airlines']}
    new, problems, fixed = [], [], 0
    for x in raw['airlines']:
        s = x['seed']
        if x.get('page') in sources:   # 已并入过的只补缺的 LOGO(上次取数时没取到 / 档位不对的)
            rec = next((a for a in data['airlines'] if a.get('source') == x.get('page')), None)
            meta = liv['airlines'].get(rec['id']) if rec else None
            if rec and x.get('logo') and not (meta or {}).get('logo') and not args.no_logo:
                logo = fetch_logo(x['logo'], os.path.join(REPO, 'assets', 'logos', rec['id'] + '.png'))
                if logo:
                    liv['airlines'][rec['id']] = {**(meta or {}), 'color': logo_color(os.path.join(REPO, logo)) or '#38bdf8', 'logo': logo}
                    fixed += 1
            continue
        x = dict(x, **{k: v for k, v in FIX.get(s['iata'].lower(), {}).items() if v})
        code = x['iata']
        iata = code or s['iata']
        ident = next((c for c in (iata.lower(), x['icao'].lower()) if c and c not in ids), None)
        cn = re.sub(r'\s*\([^)]*\)$', '', norm_zh(x.get('zh_name') or ZH_NAME.get(s['iata']) or ''))   # 去掉消歧义括注
        if not ident:
            problems.append('%s id 冲突:%s' % (s['iata'], iata))
            continue
        if not cn:
            problems.append('%s 无中文名,未并入' % ident)
            continue
        ids.add(ident)
        approx = [k for k in ('icao', 'callsign') if not x[k]]
        if code and code != s['iata']:
            approx.append('iata')
        if not x['founded']:
            approx.append('founded')
        rec = {
            'id': ident, 'region': s['region'], 'country': s['country'], 'flagCarrier': s['flag'],
            'iata': iata, 'icao': x['icao'] or None, 'callsign': x['callsign'] or None,
            'founded': x['founded'], 'base': s['country'] + s['city'] if s['country'] != s['city'] else s['city'],
            'alliance': x['alliance'],
        }
        if s['subregion']:
            rec['subregion'] = s['subregion']
        if approx:
            rec['approx'] = approx
        rec.update({'hubs': x.get('hubs', [])[:4], 'fleet': x['fleet'], 'intro': lead(norm_zh(x.get('intro'))), 'facts': [], 'source': x.get('page', '')})
        if x['fleet_size'] and x['destinations']:
            rec['facts'].append('机队规模约 %d 架,通航约 %d 个目的地。' % (x['fleet_size'], x['destinations']))
        logo = fetch_logo(x['logo'], os.path.join(REPO, 'assets', 'logos', ident + '.png')) if x.get('logo') and not args.no_logo else ''
        liv['airlines'][ident] = {'cn': cn, 'en': x['title'], 'color': (logo and logo_color(os.path.join(REPO, logo))) or '#38bdf8', 'logo': logo or None}
        new.append(rec)
    data['airlines'] += new
    data['updated'] = time.strftime('%Y-%m-%d')
    if new and '维基百科' not in data['note']:
        data['note'] += (' ' if data['note'] else '') + '2026-12-31 起新增的国外航司:代码 / 呼号 / 成立年份 / 枢纽 / 联盟 / 机队取自英文维基百科条目(source 字段),名称与简介取自中文维基百科,枢纽机场 IATA 与中文名取自维基数据;所属国家 / 总部 / 是否载旗为人工维护的名册。'
    open(ap, 'w', encoding='utf-8', newline='').write(dump_airlines(data))
    dump_json_like(lp, liv)
    if NONFREE_LOGO:   # 取自英文维基本地文件的商标图:记下源文件名,写来源说明时用
        G.dump_json(os.path.join(os.path.dirname(OUT), 'al_nonfree_logos.json'), NONFREE_LOGO)
    print('并入 %d 家,现有 %d 家;补上 LOGO %d 个;问题 %d 条' % (len(new), len(data['airlines']), fixed, len(problems)))
    for p_ in problems:
        print('  ', p_)


def main():
    p = argparse.ArgumentParser(description='航司资料取数(维基百科 + 维基数据)')
    sub = p.add_subparsers(dest='cmd', required=True)
    q = sub.add_parser('airlines'); q.add_argument('--limit', type=int, default=0); q.add_argument('--only')
    q.add_argument('--refresh', action='store_true'); q.set_defaults(fn=cmd_airlines)
    q = sub.add_parser('airlines-apply'); q.add_argument('--no-logo', action='store_true'); q.set_defaults(fn=cmd_airlines_apply)
    args = p.parse_args()
    args.fn(args)


if __name__ == '__main__':
    main()
