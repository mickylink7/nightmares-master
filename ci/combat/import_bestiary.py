"""Extract only tabular monster names, SRD statistics and links from a pinned 3.5 source."""
import argparse
from collections import Counter
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import unicodedata


REPOSITORY = 'https://github.com/olimot/srd-v3.5-md'
REVISION = 'c7f30a0ce11a579f75456746f278a4c75f67b4c1'
TABLE = re.compile(r'<table\b[^>]*>.*?</table>', re.S | re.I)
HEADING = re.compile(r'^(#{2,6}) (.*)$', re.M)
FRACTIONS = str.maketrans({'½': '1/2', '¼': '1/4', '⅓': '1/3', '⅙': '1/6', '⅛': '1/8',
                           '–': '-', '−': '-', '—': '-'})
ITALIAN = {'bugbear':'Bugbear','ghoul':'Ghoul','gnoll':'Gnoll','goblin':'Goblin','hobgoblin':'Hobgoblin',
           'kobold':'Coboldo','wolf':'Lupo','ogre':'Ogre','orc':'Orco','dire-rat':'Ratto crudele',
           'human-warrior-skeleton':'Scheletro umano guerriero','troll':'Troll',
           'human-commoner-zombie':'Zombie umano comune'}
PRODUCT_IDENTITY = re.compile(
    r'\b(?:beholder|gauth|carrion crawler|displacer beast|githyanki|githzerai|mind flayer|illithid|umber hulk|yuan[ -]ti|tanar[’\x27]ri|baatezu)\b',
    re.I,
)


def clean(text):
    return ' '.join(text.replace('\\*', '').split()).strip()


def slug(text):
    text = unicodedata.normalize('NFKD', text.lower())
    return re.sub(r'[^a-z0-9]+', '-', ''.join(c for c in text if not unicodedata.combining(c))).strip('-')


def anchor(title):
    return re.sub(r'[^\w -]', '', title.lower()).replace(' ', '-')


class Table(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.rows = []
        self.row = None
        self.cell = None
        self.caption = []
        self.in_caption = False
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        if tag == 'caption':
            self.in_caption = True
        elif tag == 'tr':
            self.row = []
        elif tag in ('td','th'):
            self.cell = [tag, int(dict(attrs).get('colspan', 1)), []]
        elif tag == 'br' and self.cell is not None:
            self.cell[2].append(' ')

    def handle_data(self, text):
        if self.in_caption:
            self.caption.append(text)
        if self.cell is not None:
            self.cell[2].append(text)

    def handle_endtag(self, tag):
        if tag == 'caption':
            self.in_caption = False
        elif tag in ('td','th') and self.cell is not None and self.row is not None:
            kind, width, parts = self.cell
            self.row.extend([(kind, clean(''.join(parts)))] * width)
            self.cell = None
        elif tag == 'tr' and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def stats(raw, challenge):
    numbers = re.sub(r'\bplus\b', '+', raw.translate(FRACTIONS).replace(',', ''), flags=re.I)
    found = re.fullmatch(r'((?:\d+(?:/\d+)? *d\d+(?: *[+-] *\d+)?)(?: *\+ *\d+ *d\d+(?: *[+-] *\d+)?)*)\s*\((\d+)\s*(?:hp)?\)', numbers, re.I)
    if not found:
        return 'PF o DV non espliciti in formato tabellare', None
    cr = challenge.translate(FRACTIONS)
    if len(cr) > 160 or not re.match(r'^\d+(?:/\d+)?\b', cr):
        return 'GS assente, condizionale o non univoco', None
    return '', (int(found[2]), re.sub(' +', '', found[1].lower()), cr)


def entries(path, text):
    headings = [(m.start(), len(m[1]), clean(m[2])) for m in HEADING.finditer(text)]
    for match in TABLE.finditer(text):
        table = Table(match[0])
        titles = [item for item in headings if item[0] < match.start()]
        if not titles:
            continue
        section_start, section_level, section = titles[-1]
        first = next((title for _, level, title in reversed(titles) if level == 2), section)
        rows = [[value for _, value in line] for line in table.rows]
        header = next((row for row in rows if 'Age' in row and 'Hit Dice (hp)' in row), None)
        if header:
            endpoint = next((pos for pos, n, title in headings if pos > match.end() and n <= section_level), len(text))
            desc = re.search(r'\*\*Challenge Ratings?:\*\*\s*(.+)', text[section_start:endpoint])
            challenges = {}
            if desc:
                challenges = dict((normalize(age), rank) for age, rank in re.findall(r'([A-Za-z ]+?)\s+(\d+)(?:;|$)', desc[1]))
            age_column = header.index('Age')
            dice_column = header.index('Hit Dice (hp)')
            for row in rows[rows.index(header)+1:]:
                if len(row) <= dice_column or not row[age_column]:
                    continue
                age = row[age_column]
                yield (section + ' — ' + age, section, row[dice_column], challenges.get(normalize(age), ''), 'dragon')
            continue
        hit = next((i for i, row in enumerate(rows) if row and row[0].lower().rstrip(':') == 'hit dice'), None)
        if hit is None:
            continue
        dice = rows[hit][1:]
        cr = next((row[1:] for row in rows if row and row[0].lower().rstrip(':') == 'challenge rating'), [])
        names = next((row[1:] for row, marked in zip(rows[:hit], table.rows[:hit])
                      if len(row) == len(dice) + 1 and not row[0] and all(value and tag == 'th'
                          for tag, value in marked[1:])), [])
        if not names and hit >= 2 and len(rows[0]) == len(dice) + 1 and not rows[0][0]:
            names = rows[0][1:]
        if not names and len(dice) == 1:
            names = [section if section.lower() not in {'combat', 'sample', 'examples'} else first]
        for index, value in enumerate(dice):
            name = names[index] if index < len(names) else ''
            yield (name, section, value, cr[index] if index < len(cr) else '', 'standard')


def normalize(value):
    return ' '.join(value.lower().split())


def load(source):
    command = ['git', '-c', 'safe.directory=' + source.as_posix(), '-C', source]
    actual = subprocess.check_output(command + ['rev-parse', 'HEAD'], text=True).strip()
    if actual != REVISION or subprocess.check_output(command + ['status', '--porcelain']).strip():
        raise ValueError('SRD source must be a clean checkout of ' + REVISION)
    records, excluded, counts = {}, [], Counter()
    paths = sorted((source / 'monsters').glob('monsters-*.md'))
    for path in paths:
        if path.name == 'monsters-as-races.md':
            continue
        for name, section, dice, cr, family in entries(path, path.read_text(encoding='utf-8-sig')):
            counts['reviewed'] += 1
            url = f'{REPOSITORY}/blob/{REVISION}/monsters/{path.name}#{anchor(section)}'
            if section.startswith('Creating a ') and (not name or name == section):
                excluded.append({'name': section, 'reason': 'Matrice di template, non scheda', 'source': url})
                continue
            name = name.replace('Will-O\ufffd-Wisp', 'Will-O\u2019-Wisp')
            reason, fields = stats(dice, cr)
            if not name:
                reason = 'Variante senza intestazione inequivocabile'
            if PRODUCT_IDENTITY.search(name):
                reason = 'Product Identity'
            if reason:
                excluded.append({'name': name or section, 'reason': reason, 'source': url})
                continue
            key = slug(re.sub(r', 1st-Level Warrior$', '', name))
            hp, hit_dice, gs = fields
            name = re.sub(r', 1st-Level Warrior$', '', name)
            record = {'id': key, 'en': name, 'it': ITALIAN.get(key), 'hp': hp, 'dice': hit_dice, 'cr': gs, 'url': url}
            if key in records:
                excluded.append({'name': name, 'reason': 'Identificativo duplicato da verificare', 'source': url})
                continue
            records[key] = record
            counts[family] += 1
    counts['imported'] = len(records)
    counts['excluded'] = len(excluded)
    counts['italian'] = sum(bool(row['it']) for row in records.values())
    if counts['reviewed'] != counts['imported'] + counts['excluded']:
        raise ValueError('Incomplete reconciliation')
    data = sorted(records.values(), key=lambda row: row['id'])
    audit = {'source': REPOSITORY, 'revision': REVISION, 'scope': 'standard SRD 3.5 monster tables',
             'sources': len(paths) - 1, **counts, 'exclusions': excluded}
    return data, audit


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('dataset', type=Path)
    parser.add_argument('audit', type=Path)
    args = parser.parse_args()
    data, audit = load(args.source.resolve())
    lines = [json.dumps(row, ensure_ascii=False, separators=(',', ':')) for row in data]
    output = '// Generated by ci/combat/import_bestiary.py. Open Game Content, see ../BESTIARIO-LICENZA.md.\nexport default [\n'
    output += ''.join('    ' + line + ',\n' for line in lines) + '];\n'
    args.dataset.write_text(output, encoding='utf-8', newline='\n')
    args.audit.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    print({key: value for key, value in audit.items() if key != 'exclusions'})


if __name__ == '__main__':
    main()
