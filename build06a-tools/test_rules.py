import copy
import unittest
from prepare_rules import prepare, CANDIDATE

class RulesTests(unittest.TestCase):
    def setUp(self):
        self.base = {'rules': {'.read':False, '.write':False, 'poc':{'.read':'auth != null'}, 'campaignTest':{'v1':{'master':{'.read':'master-only'},'inboxes':{'$box':{'.read':'box-only'}}}}}}
    def test_only_new_subtree(self):
        original=copy.deepcopy(self.base)
        result=prepare(self.base)
        self.assertEqual(self.base,original)
        self.assertEqual(result['rules'].pop('campaign'),{'v1':CANDIDATE})
        self.assertEqual(result,self.base)
    def test_existing_deny_only(self):
        self.base['rules']['campaign']={'.read':'false','.write':False,'v1':{'.read':False,'.write':'false'}}
        self.assertEqual(prepare(self.base)['rules']['campaign']['v1'],CANDIDATE)
    def test_idempotent(self):
        r=prepare(self.base); self.assertEqual(prepare(r),r)
    def test_root_read_grant(self):
        self.base['rules']['.read']='auth != null'
        with self.assertRaises(ValueError): prepare(self.base)
    def test_root_write_grant(self):
        self.base['rules']['.write']=True
        with self.assertRaises(ValueError): prepare(self.base)
    def test_root_wildcard(self):
        self.base['rules']['$root']={'.write':True}
        with self.assertRaises(ValueError): prepare(self.base)
    def test_campaign_parent_grant(self):
        self.base['rules']['campaign']={'.write':'auth != null'}
        with self.assertRaises(ValueError): prepare(self.base)
    def test_campaign_wildcard(self):
        self.base['rules']['campaign']={'$version':{'.read':True}}
        with self.assertRaises(ValueError): prepare(self.base)
    def test_existing_real_child(self):
        self.base['rules']['campaign']={'v1':{'master':{'.write':True}}}
        with self.assertRaises(ValueError): prepare(self.base)
    def test_missing_demo(self):
        del self.base['rules']['campaignTest']
        with self.assertRaises(ValueError): prepare(self.base)
    def test_missing_poc(self):
        del self.base['rules']['poc']
        with self.assertRaises(ValueError): prepare(self.base)
    def test_bad_input(self):
        with self.assertRaises(ValueError): prepare({'campaign':{'v1':{}}})

if __name__=='__main__':unittest.main(verbosity=2)
