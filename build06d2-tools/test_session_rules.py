import copy,json,sys,unittest
from pathlib import Path
from prepare_session_rules import generate,canonical
if len(sys.argv)!=3:raise SystemExit('Usage: test_session_rules.py <06D1-reference.json> <06D2-candidate.json>')
old=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig'));new=json.loads(Path(sys.argv[2]).read_text(encoding='utf-8-sig'));del sys.argv[1:]
def master(r):return r['rules']['campaign']['v1']['master']
class SessionRules(unittest.TestCase):
 def test_reproducible(self):self.assertEqual(generate(old),new)
 def test_no_mutation(self):before=canonical(old);generate(old);self.assertEqual(canonical(old),before)
 def test_exact_diff(self):a=copy.deepcopy(new);m=master(a);[m.pop(k) for k in ['current','invites','progress']];m['.write']=master(old)['.write'];m['.validate']=master(old)['.validate'];self.assertEqual(a,old)
 def test_reject_modified_baseline(self):a=copy.deepcopy(old);a['rules']['.read']=True;self.assertRaises(ValueError,generate,a)
 def test_master_only_root_write(self):self.assertEqual(master(new)['.write'],"auth != null && auth.uid === 'cxGyYjPzcqdTcDN1PrTHWDSlete2' && newData.exists()")
 def test_parent_no_grants(self):
  for k in ['current','invites','progress']:self.assertNotIn('.read',master(new)[k]);self.assertNotIn('.write',master(new)[k])
 def test_join_only_leaf(self):
  b=master(new)['invites']['$pg'];v=b['$sid'];self.assertNotIn('.write',b);self.assertNotIn('.write',v);self.assertTrue(all('.write' not in v[k] for k in ['title','openedAt','startedAt','state']));self.assertIn('data.val() === false && newData.val() === true',v['joined']['.write'])
 def test_join_requires_lobby_and_session(self):r=master(new)['invites']['$pg']['$sid']['joined']['.write'];self.assertIn("child('current/id').val() === $sid",r);self.assertIn("child('current/state').val() === 'lobby'",r)
 def test_private_projections(self):m=master(new);self.assertEqual(m['invites']['$pg']['.read'],m['inboxes']['$pg']['.read']);self.assertEqual(m['progress']['$pg']['.read'],m['inboxes']['$pg']['.read'])
 def test_progress_read_only(self):p=master(new)['progress']['$pg'];self.assertNotIn('.write',p);self.assertNotIn('.write',p['xp']);self.assertNotIn('.write',p['level'])
 def test_revision_and_receipts(self):m=master(new);self.assertTrue(m['.validate'].startswith(master(old)['.validate']));self.assertEqual(m['inboxes'],master(old)['inboxes'])
 def test_current_invite_coexist(self):self.assertIn("newData.child('current').exists() === newData.child('invites').exists()",master(new)['.validate'])
if __name__=='__main__':unittest.main(verbosity=2)
