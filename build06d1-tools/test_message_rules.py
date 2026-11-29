import copy,json,unittest,sys
from pathlib import Path
from prepare_message_rules import generate,canonical
if len(sys.argv)!=3:raise SystemExit('Usage: test_message_rules.py <06C-reference.json> <06D1-candidate.json>')
old=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig'))
new=json.loads(Path(sys.argv[2]).read_text(encoding='utf-8-sig'))
del sys.argv[1:]

def master(r):return r['rules']['campaign']['v1']['master']
class MessageRules(unittest.TestCase):
 def test_reproducible(self): self.assertEqual(generate(old),new)
 def test_no_mutation(self): before=canonical(old);generate(old);self.assertEqual(canonical(old),before)
 def test_exact_diff(self): a=copy.deepcopy(new);m=master(a);del m['inboxes'];m['.validate']=master(old)['.validate'];self.assertEqual(a,old)
 def test_reject_modified_baseline(self): a=copy.deepcopy(old);a['rules']['.read']=True;self.assertRaises(ValueError,generate,a)
 def test_no_parent_inbox_grant(self): box=master(new)['inboxes'];self.assertNotIn('.read',box);self.assertNotIn('.write',box);self.assertNotIn('.write',box['$pg']);self.assertNotIn('.write',box['$pg']['$msg'])
 def test_receipt_only_write(self): msg=master(new)['inboxes']['$pg']['$msg'];self.assertNotIn('.write',msg['text']);self.assertNotIn('.write',msg['createdAt']);self.assertIn('data.val() === false && newData.val() === true',msg['read']['.write'])
 def test_receipt_auth(self): box=master(new)['inboxes']['$pg'];r=box['.read'];self.assertIn("child('bindings').child(auth.uid)",r);self.assertIn("child('owners').child($pg)",r);self.assertIn("child('active').val() === true",r);self.assertTrue(box['$msg']['read']['.write'].startswith(r))
 def test_unchanged_revision_for_receipt(self): self.assertIn("newData.child('revision').val() === data.child('revision').val()",master(new)['.validate']);self.assertIn("newData.child('revision').val() == data.child('revision').val() + 1",master(new)['.validate'])
if __name__=='__main__':unittest.main(verbosity=2)
