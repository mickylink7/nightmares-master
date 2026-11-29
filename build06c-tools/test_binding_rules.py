import copy, unittest
from prepare_binding_rules import prepare, prepare_b06b, CANDIDATE, MASTER_UID, DEMO_UID

def fixture():
    return prepare_b06b({'rules':{'.read':False,'.write':False,'poc':{'x':{'.read':False}},'campaignTest':{'v1':{'master':{'.read':False},'inboxes':{'demo-1':{'.read':False}}}},'campaign':{'v1':copy.deepcopy(CANDIDATE)}}})

class BindingRules(unittest.TestCase):
    def setUp(self):
        self.old=fixture();self.new=prepare(self.old);self.r=self.new['rules'];self.m=self.r['campaign']['v1']['master'];self.om=self.old['rules']['campaign']['v1']['master']
    def test_poc_demo_unchanged(self):
        for k in ['poc','campaignTest']:self.assertEqual(self.r[k],self.old['rules'][k])
    def test_only_three_identity_changes_plus_master_validation(self):
        r=copy.deepcopy(self.new);m=r['rules']['campaign']['v1']['master'];del m['bindings'];del m['owners'];del m['players']['$pg']['.read'];m['.validate']=self.om['.validate'];del m['players']['$pg']['archiveReason'];m['players']['$pg']['.validate']=self.om['players']['$pg']['.validate'];self.assertEqual(r,self.old)
    def test_parent_read_master_only(self):self.assertEqual(self.r['campaign']['v1']['.read'],CANDIDATE['.read'])
    def test_no_player_write_grant(self):
        def walk(v):
            if isinstance(v,dict):
                for k,val in v.items():
                    if k=='.write': self.assertIn(val,[False,self.om['.write']])
                    else:walk(val)
        walk(self.r['campaign'])
    def test_revision_and_session_guard_unchanged(self):
        self.assertEqual(self.m['.write'],self.om['.write']);self.assertTrue(self.m['.validate'].startswith(self.om['.validate']))
    def test_both_indices_must_exist_together(self):self.assertIn("newData.child('bindings').exists() === newData.child('owners').exists()",self.m['.validate'])
    def test_self_binding_read_exact_uid_only(self):
        self.assertNotIn('.read',self.m['bindings']);self.assertEqual(self.m['bindings']['$uid']['.read'],'auth != null && auth.uid === $uid')
    def test_player_profile_checks_both_indices_active(self):
        rule=self.m['players']['$pg']['.read'];self.assertIn(".child('bindings').child(auth.uid).val() === $pg",rule);self.assertIn(".child('owners').child($pg).val() === auth.uid",rule);self.assertIn("data.child('active').val() === true",rule)
    def test_owner_map_not_readable_by_player(self):self.assertNotIn('.read',self.m['owners']);self.assertNotIn('.read',self.m['owners']['$pg'])
    def test_validation_requires_bidirectional_match(self):
        self.assertIn("child('owners').child(newData.val()).val() === $uid",self.m['bindings']['$uid']['.validate']);self.assertIn("child('bindings').child(newData.val()).val() === $pg",self.m['owners']['$pg']['.validate'])
    def test_validation_requires_active_pg(self):
        for rule in [self.m['bindings']['$uid']['.validate'],self.m['owners']['$pg']['.validate']]:self.assertIn("child('active').val() === true",rule)
    def test_reserved_identifiers_denied(self):
        for rule in [self.m['bindings']['$uid']['.validate'],self.m['owners']['$pg']['.validate']]:
            for k in [MASTER_UID,DEMO_UID,'local-test-','__proto__','constructor','prototype']:self.assertIn(k,rule)
    def test_archive_shape_checks_retained(self):self.assertEqual(self.m['$other'],{'.validate':False});self.assertEqual(self.m['sessions'],self.om['sessions'])
    def test_reject_modified_baseline(self):
        s=copy.deepcopy(self.old);s['rules']['campaign']['v1']['master']['.write']=True
        with self.assertRaises(ValueError):prepare(s)
    def test_reject_root_grant(self):
        s=copy.deepcopy(self.old);s['rules']['.read']=True
        with self.assertRaises(ValueError):prepare(s)
    def test_reject_ancestor_wildcard(self):
        s=copy.deepcopy(self.old);s['rules']['campaign']['$any']={}
        with self.assertRaises(ValueError):prepare(s)
    def test_reject_missing_poc_or_demo(self):
        for k in ['poc','campaignTest']:
            s=copy.deepcopy(self.old);del s['rules'][k]
            with self.assertRaises(ValueError):prepare(s)
    def test_does_not_modify_source(self):self.assertEqual(self.old,fixture())
    def test_archive_reason_enum(self):
        rule=self.m['players']['$pg']['archiveReason']['.validate'];self.assertIn("newData.val() === 'retired'",rule);self.assertIn("newData.val() === 'deceased'",rule)
    def test_archived_player_no_owner(self):
        rule=self.m['players']['$pg']['.validate'];self.assertIn("!newData.parent().parent().child('owners').child($pg).exists()",rule);self.assertIn("newData.child('active').val() === false",rule)
if __name__=='__main__':unittest.main(verbosity=2)
