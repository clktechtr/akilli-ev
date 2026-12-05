#!/usr/bin/env python3
"""Cihaz yazilimlarindaki donanim ayar listelerinden (OPTS / hazir profiller) panelin kullanacagi katalogu uretir:
   bin/donanim.json  ->  { rol: { "opts": [{key,label,def,choices}], "presets": [{name,kv}] } }
   Kullanim: python3 katalog.py bin/donanim.json"""
import json, re, sys

def read(p): return open(p, encoding='utf-8').read()

ortak = read('ortak/akilli_ortak.h') + '\n' + read('ortak/ao_ekran.h')
macros = dict(re.findall(r'#define\s+(AO_\w+SECENEKLERI)\s+"([^"]*)"', ortak))

def strs(block):
    return re.findall(r'\{\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*(?:,\s*("(?:[^"\\]|\\.)*"|\w+)\s*,\s*("(?:[^"\\]|\\.)*"|\w+))?\s*\}', block)

def unq(t): return t[1:-1] if t.startswith('"') else t

def opts_from(block):
    out = []
    for m in re.finditer(r'\{\s*"([^"]+)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*,\s*"([^"]*)"\s*,\s*("(?:[^"\\]|\\.)*"|\w+)\s*\}', block):
        k, label, d, ch = m.groups()
        if ch == 'nullptr': choices = None
        elif ch.startswith('"'): choices = ch[1:-1].split('|')
        else: choices = macros.get(ch, '').split('|') if ch in macros else None
        out.append({'key': k, 'label': label.replace('\\"', '"'), 'def': d, 'choices': choices})
    return out

def presets_from(block):
    return [{'name': n.replace('\\"', '"'), 'kv': kv} for n, kv in re.findall(r'\{\s*"((?:[^"\\]|\\.)*)"\s*,\s*"([^"]*=[^"]*)"\s*\}', block)]

def macro_block(name):
    m = re.search(r'#define\s+' + name + r'\s*\\\n(.*?)(?=\n#define|\nstatic|\n//|\nstruct)', ortak, re.S)
    return m.group(1) if m else ''

def array_block(src, name):
    m = re.search(name + r'\[\]\s*=\s*\{(.*?)\n\};', src, re.S)
    b = m.group(1) if m else ''
    return re.sub(r'\b(AO_\w+_(?:ROWS|ROW))\b,?', lambda mm: macro_block(mm.group(1)) + ',', b)

oda_base = opts_from(macro_block('AO_ODA_OPT_ROWS'))
oda = {'opts': opts_from(array_block(read('oda_unit/oda_unit.ino'), 'OPTS')), 'presets': presets_from(macro_block('AO_ODA_PRESET_ROWS'))}
g = read('genel_unit/genel_unit.ino')
genel = {'opts': opts_from(array_block(g, 'OPTS')), 'presets': presets_from(array_block(g, 'PRESETS'))}
pl = read('oda_unit_pil/oda_unit_pil.ino')
pil = {'opts': opts_from(array_block(pl, 'OPTS')), 'presets': oda['presets']}
cat = {'oda': oda, 'oda_pil': pil, 'oda_pil_li': pil, 'genel': genel, 'kombi': {'opts': opts_from(array_block(read('kombi_unit/kombi_unit.ino'), 'OPTS')), 'presets': presets_from(array_block(read('kombi_unit/kombi_unit.ino'), 'PRESETS'))}}
assert len(oda['opts']) >= 10 and len(oda['presets']) >= 5 and len(genel['opts']) >= 10 and len(genel['presets']) >= 5, 'katalog bos'
json.dump(cat, open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('katalog:', {k: (len(v['opts']), len(v['presets'])) for k, v in cat.items()})
