#!/usr/bin/env python3
"""Add tightly scoped player identity reads and mirrored binding validation. Does not deploy."""
import argparse, copy, json, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'build06b-tools'))
from prepare_restore_rules import prepare as prepare_b06b, MASTER_UID, CANDIDATE, unique, denied
DEMO_UID='llr6YTSUnAXZLWGspG6x5djIlsx1'

def valid_uid(expr):
    return (f"{expr}.matches(/^[A-Za-z0-9_-]{{1,128}}$/) && !{expr}.matches(/^[0-9]+$/) && !{expr}.matches(/^local-test-/)"
            + ''.join(f" && {expr} !== '{k}'" for k in ['__proto__','prototype','constructor',MASTER_UID,DEMO_UID]))

def valid_pg(expr):
    return f"{expr}.matches(/^[A-Za-z0-9_-]{{1,80}}$/) && !{expr}.matches(/^[0-9]+$/)" + ''.join(f" && {expr} !== '{k}'" for k in ['__proto__','prototype','constructor'])

def prepare(source):
    if not isinstance(source,dict) or set(source)!={'rules'}: raise ValueError('Expected exported rules.')
    r=source['rules'];campaign=r.get('campaign',{})
    if not isinstance(r,dict) or not isinstance(campaign,dict) or not denied(r) or not denied(campaign) or any(k.startswith('$') for k in r) or any(k.startswith('$') for k in campaign): raise ValueError('Ancestor grant/wildcard.')
    baseline=copy.deepcopy(source);baseline['rules']['campaign']['v1']=copy.deepcopy(CANDIDATE)
    expected=prepare_b06b(baseline)['rules']['campaign']['v1']
    if campaign.get('v1')!=expected: raise ValueError('Expected exact Build 06B campaign/v1 rules.')
    result=copy.deepcopy(source);m=result['rules']['campaign']['v1']['master']
    root="root.child('campaign/v1/master')"
    m['.validate'] += " && newData.child('bindings').exists() === newData.child('owners').exists()"
    # Child-specific reads; no player parent read and no player write. Master retains inherited read.
    m['players']['$pg']['.read']=("auth != null && "+root+".child('bindings').child(auth.uid).val() === $pg && "+root+".child('owners').child($pg).val() === auth.uid && data.child('active').val() === true")
    pg=m['players']['$pg']
    pg['.validate'] += " && (!newData.child('archiveReason').exists() || (newData.child('active').val() === false && (newData.child('archiveReason').val() === 'retired' || newData.child('archiveReason').val() === 'deceased'))) && (newData.child('active').val() === true || !newData.parent().parent().child('owners').child($pg).exists())"
    pg['archiveReason']={'.validate':"newData.isString() && (newData.val() === 'retired' || newData.val() === 'deceased')"}
    m['bindings']={'.validate':'newData.hasChildren()', '$uid':{
        '.read':'auth != null && auth.uid === $uid',
        '.validate':valid_uid('$uid')+" && newData.isString() && "+valid_pg('newData.val()')+" && newData.parent().parent().child('players').child(newData.val()).child('active').val() === true && newData.parent().parent().child('owners').child(newData.val()).val() === $uid"}}
    m['owners']={'.validate':'newData.hasChildren()', '$pg':{
        '.validate':valid_pg('$pg')+" && newData.isString() && "+valid_uid('newData.val()')+" && newData.parent().parent().child('players').child($pg).child('active').val() === true && newData.parent().parent().child('bindings').child(newData.val()).val() === $pg"}}
    return result

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('current',type=Path);p.add_argument('candidate',type=Path);a=p.parse_args()
    try:
        result=prepare(json.loads(a.current.read_text(encoding='utf-8-sig'),object_pairs_hook=unique))
        with a.candidate.open('x',encoding='utf-8') as f:f.write(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    except (ValueError,OSError,AttributeError,KeyError,TypeError) as e:p.exit(1,f'ABORT: {e}\n')
    print('Candidate generated. Scoped player identity reads; POC/demo unchanged. NOT DEPLOYED.')
if __name__=='__main__':main()
