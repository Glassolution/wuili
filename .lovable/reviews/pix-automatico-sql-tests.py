"""Draft SQL tests: only local 127.0.0.1:55433, never Cloud credentials."""
import unittest,psycopg2,threading
from pathlib import Path
from uuid import uuid4
CONNECT=dict(host='127.0.0.1',port=55433,user='nobody',dbname='postgres',sslmode='disable')
class PixSQL(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.db=psycopg2.connect(**CONNECT);cls.db.autocommit=True;cls.db.set_client_encoding("UTF8");cls.cur=cls.db.cursor()
  cls.cur.execute("""DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; DO $$BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END$$;
  DO $$BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END$$;
  DO $$BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END$$;
  CREATE TABLE subscriptions(id uuid PRIMARY KEY,user_id uuid,provider text,purchase_kind text,status text,payment_method text,
  validapay_subscription_id text,validapay_charge_id text,current_period_start timestamptz,current_period_end timestamptz,
  amount numeric,updated_at timestamptz DEFAULT now(),cancel_at_period_end boolean DEFAULT false,cancelled_at timestamptz,past_due_em timestamptz);
  CREATE TABLE refund_requests(subscription_id uuid,keep_access boolean,status text);CREATE TABLE user_roles(user_id uuid,role text);""")
  cls.cur.execute(Path(__file__).with_name('pix-automatico-etapa-1.sql').read_text())
 @classmethod
 def tearDownClass(cls):cls.cur.close();cls.db.close()
 def setUp(self):
  self.cur.execute('BEGIN');self.id=str(uuid4());self.user=str(uuid4())
  self.cur.execute("INSERT INTO subscriptions(id,user_id,provider,purchase_kind,status,payment_method,validapay_subscription_id) VALUES(%s,%s,'validapay','recurring','pending','pix_automatico','sub_fixture')",(self.id,self.user))
 def tearDown(self):self.cur.execute('ROLLBACK')
 def one(self,sql,args=()):self.cur.execute(sql,args);row=self.cur.fetchone();return row[0] if row else None
 def paid(self,charge='cha_first',start='2027-01-02',end='2027-02-02'):
  return self.one("SELECT validapay_record_paid_cycle(%s,%s,'sub_fixture','pix_automatico',39.9,%s,%s,%s)",(self.id,charge,start,start,end))
 def test_first_payment(self):
  self.assertTrue(self.paid()['advanced']);self.assertEqual(self.one('SELECT status FROM subscriptions WHERE id=%s',(self.id,)),'active')
 def test_renewal(self):
  self.paid();self.assertTrue(self.paid('cha_renewal','2027-02-02','2027-03-02')['advanced'])
 def test_repeated_payment_success_and_renewed(self):
  self.paid();self.assertEqual(self.paid(),dict(advanced=False,duplicate=True));self.assertEqual(self.one('SELECT count(*) FROM validapay_paid_cycles'),1)
 def test_out_of_order(self):
  self.paid('cha_new','2027-02-02','2027-03-02');self.assertFalse(self.paid()['advanced']);self.assertEqual(str(self.one('SELECT current_period_end::date FROM subscriptions WHERE id=%s',(self.id,))),'2027-03-02')
 def test_authorization_does_not_grant_access(self):
  self.assertIsNone(self.one('SELECT situacao FROM assinatura_situacao(%s)',(self.user,)))
 def test_fail_then_paid(self):
  self.paid();self.one("SELECT validapay_record_pix_retry(%s,'2027-02-02','2027-02-02','2027-02-04')",(self.id,));self.assertTrue(self.paid('cha_renewal','2027-02-04','2027-03-04')['advanced']);self.assertIsNone(self.one('SELECT pix_auto_retry_at FROM subscriptions WHERE id=%s',(self.id,)))
 def test_stale_failure_does_not_override_payment(self):
  self.paid();self.assertFalse(self.one("SELECT validapay_record_pix_retry(%s,'2027-01-01','2027-01-01','2027-01-02')",(self.id,)))
 def test_weekend(self):self.assertEqual(str(self.one("SELECT validapay_pix_auto_ate('2027-01-01','2027-01-04',NULL)::date")),'2027-01-05')
 def test_holiday(self):self.assertEqual(str(self.one("SELECT validapay_pix_auto_ate('2027-01-01','2027-01-05',NULL)::date")),'2027-01-06')
 def test_max_grace(self):self.assertEqual(str(self.one("SELECT validapay_pix_auto_ate('2027-01-01',NULL,'2027-02-15')::date")),'2027-01-11')
 def test_unpaid_no_retry_access(self):self.assertIsNone(self.one("SELECT validapay_pix_auto_ate(NULL,'2027-01-04','2027-01-05')"))
 def test_cancelled_contract_never_reactivates(self):
  self.cur.execute("UPDATE subscriptions SET status='cancelled' WHERE id=%s",(self.id,))
  with self.assertRaises(psycopg2.Error):self.paid()
 def test_switch_off_by_default(self):self.assertFalse(self.one('SELECT enabled FROM validapay_pix_auto_config WHERE id=1'))
 def test_two_tabs(self):
  self.assertTrue(self.one("SELECT validapay_reserve_pix_operation(%s,%s,'checkout')",(self.user,self.id)));self.assertFalse(self.one("SELECT validapay_reserve_pix_operation(%s,%s,'switch')",(self.user,self.id)))
 def test_same_charge_cannot_activate_two_people(self):
  self.paid();other=str(uuid4());self.cur.execute("INSERT INTO subscriptions(id,user_id,provider,purchase_kind,status) VALUES(%s,%s,'validapay','recurring','pending')",(other,str(uuid4())))
  with self.assertRaises(psycopg2.Error):self.one("SELECT validapay_record_paid_cycle(%s,'cha_first','sub_other','pix_automatico',39.9,'2027-01-02','2027-01-02','2027-02-02')",(other,))
 def test_server_only_grants_and_rls(self):
  for table in ['validapay_paid_cycles','validapay_pix_operations','validapay_pix_auto_config']:
   self.assertFalse(self.one('SELECT has_table_privilege(\'authenticated\',%s,\'SELECT\')',(table,)))
   self.assertTrue(self.one('SELECT relrowsecurity FROM pg_class WHERE oid=%s::regclass',(table,)))
  self.assertFalse(self.one("SELECT has_function_privilege('authenticated','validapay_record_pix_retry(uuid,timestamptz,timestamptz,timestamptz)','EXECUTE')"))
 def test_old_providers_keep_status_rule(self):
  self.cur.execute("UPDATE subscriptions SET status='active',provider='stripe',current_period_end=now()-interval '100 days' WHERE id=%s",(self.id,));self.assertEqual(self.one('SELECT situacao FROM assinatura_situacao(%s)',(self.user,)),'ativo')
 def test_concurrent_identical_payments(self):
  c=psycopg2.connect(**CONNECT);c.autocommit=True;q=c.cursor();sid=str(uuid4());uid=str(uuid4())
  q.execute("INSERT INTO subscriptions(id,user_id,provider,purchase_kind,status,validapay_subscription_id) VALUES(%s,%s,'validapay','recurring','pending','sub_concurrent')",(sid,uid))
  barrier=threading.Barrier(2);results=[];errors=[]
  def worker():
   conn=psycopg2.connect(**CONNECT)
   try:
    cur=conn.cursor();cur.execute("SET statement_timeout='10s'");barrier.wait()
    cur.execute("SELECT validapay_record_paid_cycle(%s,'cha_concurrent','sub_concurrent','pix_automatico',39.9,'2027-01-02','2027-01-02','2027-02-02')",(sid,));results.append(cur.fetchone()[0]);conn.commit()
   except Exception as e:errors.append(type(e).__name__)
   finally:conn.close()
  threads=[threading.Thread(target=worker) for _ in range(2)]
  for t in threads:t.start()
  for t in threads:t.join()
  q.execute('DELETE FROM validapay_paid_cycles WHERE subscription_id=%s',(sid,));q.execute('DELETE FROM subscriptions WHERE id=%s',(sid,));q.close();c.close()
  self.assertEqual(errors,[]);self.assertEqual(sum(r['advanced'] for r in results),1);self.assertEqual(sum(r['duplicate'] for r in results),1)
 def test_period_without_charge_still_advances(self):
  self.cur.execute("UPDATE subscriptions SET status='active',current_period_end='2027-01-01' WHERE id=%s",(self.id,));self.assertTrue(self.paid()['advanced'])
 def test_verified_abandoned_checkout_releases(self):
  self.one("SELECT validapay_reserve_pix_operation(%s,%s,'checkout')",(self.user,self.id));oid=self.one('SELECT id FROM validapay_pix_operations WHERE subscription_id=%s',(self.id,))
  self.assertTrue(self.one('SELECT validapay_release_pix_checkout(%s,%s,%s,false)',(oid,self.user,self.id)));self.assertEqual(self.one('SELECT status FROM subscriptions WHERE id=%s',(self.id,)),'expired')
 def test_release_does_not_destroy_paid_period(self):
  self.one("SELECT validapay_reserve_pix_operation(%s,%s,'checkout')",(self.user,self.id));oid=self.one('SELECT id FROM validapay_pix_operations WHERE subscription_id=%s',(self.id,));self.paid()
  self.assertFalse(self.one('SELECT validapay_release_pix_checkout(%s,%s,%s,false)',(oid,self.user,self.id)));self.assertEqual(self.one('SELECT status FROM subscriptions WHERE id=%s',(self.id,)),'active')
 def test_switch_uncertainty_is_not_released(self):
  self.one("SELECT validapay_reserve_pix_operation(%s,%s,'switch')",(self.user,self.id));oid=self.one('SELECT id FROM validapay_pix_operations WHERE subscription_id=%s',(self.id,))
  self.assertFalse(self.one('SELECT validapay_release_pix_checkout(%s,%s,%s,false)',(oid,self.user,self.id)))
 def test_existing_pix_keeps_three_days(self):
  self.cur.execute("UPDATE subscriptions SET status='active',payment_method='pix',current_period_end=now()-interval '4 days' WHERE id=%s",(self.id,));self.assertEqual(self.one('SELECT situacao FROM assinatura_situacao(%s)',(self.user,)),'encerrada')
 def test_paid_operation_completes_without_second_checkout(self):
  self.assertTrue(self.one("SELECT validapay_reserve_pix_operation(%s,%s,'checkout')",(self.user,self.id)));self.paid();self.assertEqual(self.one('SELECT state FROM validapay_pix_operations WHERE subscription_id=%s',(self.id,)),'completed')
 def test_failed_without_retry_reports_failure(self):
  self.paid();self.one("SELECT validapay_record_pix_retry(%s,'2027-02-02','2027-02-02',NULL)",(self.id,))
  self.assertEqual(self.one('SELECT motivo FROM assinatura_situacao(%s)',(self.user,)),'pagamento_falhou_pix_automatico')
  self.assertTrue(self.one('SELECT pix_auto_failed FROM subscriptions WHERE id=%s',(self.id,)))
 def test_payment_clears_failed_notice(self):
  self.paid();self.one("SELECT validapay_record_pix_retry(%s,'2027-02-02','2027-02-02',NULL)",(self.id,));self.paid('cha_after_failure','2027-02-03','2027-03-03')
  self.assertFalse(self.one('SELECT pix_auto_failed FROM subscriptions WHERE id=%s',(self.id,)))
if __name__=='__main__':unittest.main(verbosity=2)
