import copy
import unittest
from prepare_restore_rules import prepare, CANDIDATE, MASTER_UID

class RestoreRules(unittest.TestCase):
    def setUp(self):
        self.source={'rules':{'.read':False,'.write':False,'poc':{'stress':{'.read':'test'}},'campaignTest':{'v1':{'master':{'.write':'demo'},'inboxes':{'demo-1':{'.read':'demo'}}}},'campaign':{'v1':copy.deepcopy(CANDIDATE)}}}
    def test_only_master_path_added(self):
        next=prepare(self.source)
        master=next['rules']['campaign']['v1'].pop('master')
        self.assertEqual(next,self.source)
        self.assertIn(MASTER_UID,master['.write'])
        self.assertEqual(self.source['rules']['campaign']['v1'],CANDIDATE)
    def test_root_campaign_not_writable(self):
        n=prepare(self.source)['rules'];self.assertIs(n['.write'],False);self.assertIs(n['campaign']['v1']['.write'],False)
    def test_master_denies_deletion_and_current_session(self):
        rule=prepare(self.source)['rules']['campaign']['v1']['master']['.write'];self.assertIn('newData.exists()',rule);self.assertIn("!data.child('current').exists()",rule);self.assertIn("!newData.child('current').exists()",rule)
    def test_revision_and_schema(self):
        rule=prepare(self.source)['rules']['campaign']['v1']['master']['.validate'];self.assertIn("data.child('revision').val() + 1",rule);self.assertIn("newData.child('schemaVersion').val() == 1",rule)
    def test_extra_fields_denied(self):
        m=prepare(self.source)['rules']['campaign']['v1']['master'];self.assertIs(m['$other']['.validate'],False);self.assertIs(m['players']['$pg']['$other']['.validate'],False)
    def test_demo_rules_not_copied(self):
        m=prepare(self.source)['rules']['campaign']['v1']['master'];self.assertNotEqual(m['.write'],'demo');self.assertNotIn('inboxes',m)
    def test_reject_root_grant(self):
        self.source['rules']['.write']='auth != null';self.assertRaises(ValueError,prepare,self.source)
    def test_reject_root_wildcard(self):
        self.source['rules']['$any']={};self.assertRaises(ValueError,prepare,self.source)
    def test_reject_ancestor_grant(self):
        self.source['rules']['campaign']['.read']=True;self.assertRaises(ValueError,prepare,self.source)
    def test_reject_ancestor_wildcard(self):
        self.source['rules']['campaign']['$any']={};self.assertRaises(ValueError,prepare,self.source)
    def test_reject_already_changed_campaign(self):
        self.source['rules']['campaign']['v1']['master']={};self.assertRaises(ValueError,prepare,self.source)
    def test_reject_missing_poc(self):
        del self.source['rules']['poc'];self.assertRaises(ValueError,prepare,self.source)
    def test_reject_missing_demo(self):
        del self.source['rules']['campaignTest'];self.assertRaises(ValueError,prepare,self.source)
    def test_reject_non_rules(self):
        self.assertRaises(ValueError,prepare,{'schemaVersion':1})

if __name__=='__main__': unittest.main(verbosity=2)
