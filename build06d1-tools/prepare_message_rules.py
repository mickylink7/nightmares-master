"""Generate 06D1 rules only from the reviewed full 06C candidate. Never deploy."""
import argparse
import copy
import hashlib
import json
from pathlib import Path

MASTER='cxGyYjPzcqdTcDN1PrTHWDSlete2'
BASELINE='38487b6af0f49e3c8c92b4be623ade08c2aaba8d79e1c0152d44d60229dc5323'

def canonical(r):
    return json.dumps(r,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode('utf-8')

def generate(current):
    if hashlib.sha256(canonical(current)).hexdigest()!=BASELINE:
        raise ValueError('06C baseline mismatch: review current rules; no output written')
    candidate=copy.deepcopy(current)
    m=candidate['rules']['campaign']['v1']['master']
    revision="((!data.exists() && newData.child('revision').val() == 1) || (data.exists() && newData.child('revision').val() == data.child('revision').val() + 1))"
    assert revision in m['.validate']
    m['.validate']=m['.validate'].replace(revision,
        f"(auth != null && ((auth.uid === '{MASTER}' && {revision}) || (auth.uid !== '{MASTER}' && data.exists() && newData.child('revision').val() === data.child('revision').val())))")
    own=("auth != null && root.child('campaign/v1/master').child('bindings').child(auth.uid).val() === $pg && "
         "root.child('campaign/v1/master').child('owners').child($pg).val() === auth.uid && "
         "root.child('campaign/v1/master').child('players').child($pg).child('active').val() === true")
    safe=lambda var: (f"{var}.matches(/^[A-Za-z0-9_-]{{1,80}}$/) && !{var}.matches(/^[0-9]+$/) && "
                     f"{var} !== '__proto__' && {var} !== 'prototype' && {var} !== 'constructor'")
    m['inboxes']={'.validate':'newData.hasChildren()', '$pg':{
        '.read':own,
        '.validate':safe('$pg')+" && newData.hasChildren() && newData.parent().parent().child('players').child($pg).exists()",
        '$msg':{
            '.validate':safe('$msg')+" && newData.hasChildren(['text','createdAt','read'])",
            'text':{'.validate':'newData.isString() && newData.val().length > 0 && newData.val().length <= 500'},
            'createdAt':{'.validate':'newData.isNumber() && newData.val() % 1 == 0 && newData.val() >= 1 && newData.val() <= 9007199254740991'},
            'read':{'.write':own+" && data.exists() && data.val() === false && newData.val() === true",'.validate':'newData.isBoolean()'},
            '$other':{'.validate':False}
        }
    }}
    return candidate

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('current',type=Path);p.add_argument('candidate',type=Path);a=p.parse_args()
    if a.current.resolve()==a.candidate.resolve():raise SystemExit('Separate candidate path required')
    if a.candidate.exists():raise SystemExit('Candidate already exists; choose a fresh path')
    try:
        current=json.loads(a.current.read_text(encoding='utf-8-sig'));candidate=generate(current)
        with a.candidate.open('x',encoding='utf-8') as f:json.dump(candidate,f,ensure_ascii=False,indent=2);f.write('\n')
    except (ValueError,OSError) as exc:raise SystemExit(str(exc))
    print('06D1 candidate generated. NOT DEPLOYED.')
