"""SQL regressions in an isolated PostgreSQL, each case rolls back.
Start a local PostgreSQL at 127.0.0.1:55432; never uses Cloud PG environment.
Run: python3 supabase/tests/fluxo_telas_test.py
Requires psycopg2-binary. Migration path can be passed as the first argument.
"""
import json
import sys
import unittest
from pathlib import Path
from uuid import uuid4
import psycopg2

ROOT = Path(__file__).resolve().parents[2]
SQL_PATH = Path(sys.argv.pop(1)) if len(sys.argv) > 1 else None
MIGRATION = SQL_PATH.read_text() if SQL_PATH else '\n'.join((ROOT / 'drizzle/migrations' / name).read_text() for name in [
 '0124_fluxo_telas_eventos_vinculos_pagamentos.sql',
 '0125_fluxo_telas_consultas_agregadas.sql',
 '0126_fluxo_telas_vinculos_em_lote.sql',
 '0127_fluxo_telas_visitantes_sem_cruzamento.sql',
 '0128_fluxo_telas_plano_de_execucao.sql',
 '0129_fluxo_telas_evidencia_e_limite_tolerante.sql',
 '0131_fluxo_telas_conta_e_vinculo_tolerante.sql',
])
# Todas as telas da lousa (02/01/2027): entregue à Lovable por este arquivo.
MIGRATION += '\n' + (ROOT / '.lovable/reviews/lousa-todas-as-telas.sql').read_text()
ADMIN='00000000-0000-0000-0000-000000000001'
USER='00000000-0000-0000-0000-000000000002'
VISITOR='00000000-0000-0000-0000-000000000003'

class FluxoSQL(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = psycopg2.connect(host='127.0.0.1', port=55432, user='postgres', dbname='postgres', sslmode='disable')
        cls.db.autocommit=True
        cls.cur=cls.db.cursor()
        cls.cur.execute('''DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;
        CREATE SCHEMA IF NOT EXISTS auth;
        DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
        GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
        CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
        CREATE TABLE public.profiles(user_id uuid PRIMARY KEY,created_at timestamptz DEFAULT now(), visitor_id text,signup_source text,is_admin boolean DEFAULT false);
        CREATE OR REPLACE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE user_id=$1 AND is_admin)$$;
        CREATE TABLE landing_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event text,visitor_id text,device text,referrer text,created_at timestamptz DEFAULT now(),detail text,origem text,utm_medium text,utm_campaign text,browser_kind text,trafego text);
        CREATE INDEX landing_events_visitor_idx ON landing_events(visitor_id);
        CREATE TABLE user_page_views(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,path text,viewed_at timestamptz DEFAULT now());
        CREATE TABLE mobile_home_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,session_id text DEFAULT '',event_name text NOT NULL,detail text,product_id text,elapsed_ms integer,device text,created_at timestamptz NOT NULL DEFAULT now());
        CREATE TABLE subscriptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,amount numeric,status text,is_trial boolean DEFAULT false,duplicate_of_subscription_id uuid,provider text,payment_method text,validapay_charge_id text,validapay_subscription_id text,mp_payment_id text,origin_paid_at timestamptz,current_period_start timestamptz,created_at timestamptz DEFAULT now());
        CREATE TABLE validapay_webhook_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),event text,status text,processed boolean,error text,amount numeric,payload jsonb DEFAULT '{}',created_at timestamptz DEFAULT now(),subscription_id text,charge_id text,payment_id text);
        ''')
        original=next((ROOT/'drizzle/migrations').glob('0109*')).read_text()
        for name in ['landing_tipo_trafego','rpc_landing_track','rpc_signup_track','admin_rastreio_visitas']:
            start=original.index('CREATE FUNCTION public.'+name) if 'CREATE FUNCTION public.'+name in original else original.index('CREATE OR REPLACE FUNCTION public.'+name)
            fn=original[start:original.index('$function$;', start)+len('$function$;')]
            cls.cur.execute(fn)
            if name=='admin_rastreio_visitas':
                cls.original=fn.replace('public.admin_rastreio_visitas(', 'public.original_rastreio(')
                cls.cur.execute(cls.original)
        cls.cur.execute(MIGRATION)
    @classmethod
    def tearDownClass(cls): cls.cur.close(); cls.db.close()
    def setUp(self):
        self.cur.execute('BEGIN')
        self.cur.execute("INSERT INTO profiles(user_id,is_admin,created_at) VALUES(%s,true,now()-interval '10 days')",(ADMIN,))
        self.auth(ADMIN)
    def tearDown(self): self.cur.execute('ROLLBACK')
    def auth(self,u): self.cur.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(u or '',))
    def value(self,sql,args=()): self.cur.execute(sql,args); return self.cur.fetchone()[0]
    def profile(self,u=USER,visitor=VISITOR,google=False,old=False):
        self.cur.execute("INSERT INTO profiles(user_id,visitor_id,created_at,signup_source) VALUES(%s,%s,now()-(CASE WHEN %s THEN interval '10 days' ELSE interval '40 minutes' END),%s)",(u,visitor,old,'google' if google else 'email'))
        self.cur.execute("INSERT INTO visitor_accounts(visitor_id,user_id,source) VALUES(%s,%s,'perfil')",(visitor,u))
    def event(self,event='landing_view',visitor=VISITOR,age='1 hour',device='mobile',trafego='real',u=None):
        self.cur.execute("INSERT INTO landing_events(event,visitor_id,created_at,device,trafego,user_id) VALUES(%s,%s,now()-%s::interval,%s,%s,%s)",(event,visitor,age,device,trafego,u))
    def flow(self,device=None,telas=None,empty=False):
        data=self.value("SELECT admin_fluxo_telas(now()-interval '1 day',now()-(CASE WHEN %s THEN interval '2 days' ELSE interval '0' END),%s,%s)",(empty,device,telas or ['landing','email','conta','planos','pagamento']))
        stages=data['telas']
        for a,b in zip(stages,stages[1:]): self.assertEqual(a['passaram'],b['chegaram'])
        self.assertEqual(sum(s['sairam'] for s in stages)+data['pagaram'],stages[0]['chegaram'])
        return data
    def subscription(self,status='active',amount=40,provider='validapay',u=USER,charge='charge1'):
        return self.value("INSERT INTO subscriptions(user_id,status,amount,provider,payment_method,validapay_charge_id,validapay_subscription_id,created_at,current_period_start) VALUES(%s,%s,%s,%s,'pix',%s,%s,now()-interval '20 minutes',now()-interval '15 minutes') RETURNING id",(u,status,amount,provider,charge,charge+'sub'))
    def paid_event(self,status='PAID',event='subscription.activated',amount=40,error=None,cycle=1,charge='charge1'):
        self.cur.execute("INSERT INTO validapay_webhook_events(event,status,processed,error,amount,charge_id,payload,created_at) VALUES(%s,%s,true,%s,%s,%s,%s,now()-interval '15 minutes')",(event,status,error,amount,charge,json.dumps({'currentCycle':{'amount':40,'cycleNumber':cycle}})))
    def test_old_calls_and_new_signup_events(self):
        self.auth(None)
        for name,event in [('rpc_landing_track','landing_view'),('rpc_signup_track','signup_view'),('rpc_signup_track','signup_form_view'),('rpc_signup_track','plans_view'),('rpc_signup_track','checkout_open')]:
            self.assertTrue(self.value('SELECT '+name+'(%s,%s)',(event,VISITOR)))
        self.assertEqual(self.value('SELECT count(*) FROM landing_events'),5)
    def test_event_id_deduplication(self):
        self.auth(None); eid=str(uuid4())
        for _ in range(2): self.assertTrue(self.value('SELECT rpc_signup_track(%s,%s,p_event_id=>%s)',('signup_view',VISITOR,eid)))
        self.assertEqual(self.value('SELECT count(*) FROM landing_events'),1)
    def test_server_user_and_link(self):
        self.profile();self.auth(USER)
        self.value('SELECT rpc_signup_track(%s,%s)',('plans_view',VISITOR))
        self.assertEqual(str(self.value('SELECT user_id FROM landing_events')),USER)
        self.assertEqual(self.value('SELECT count(*) FROM visitor_accounts'),1)
    def test_limit_last_24h_both_rpcs(self):
        self.auth(None)
        self.cur.execute("INSERT INTO landing_events(event,visitor_id) SELECT 'landing_view',%s FROM generate_series(1,499)",(VISITOR,))
        self.assertTrue(self.value("SELECT rpc_landing_track('landing_view',%s)",(VISITOR,)))
        self.assertTrue(self.value("SELECT rpc_signup_track('signup_start',%s)",(VISITOR,)))
        self.assertEqual(self.value('SELECT count(*) FROM landing_events'),500)
    def test_limit_ignores_old_events(self):
        self.auth(None)
        self.cur.execute("INSERT INTO landing_events(event,visitor_id,created_at) SELECT 'landing_view',%s,now()-interval '25 hours' FROM generate_series(1,500)",(VISITOR,))
        self.assertTrue(self.value("SELECT rpc_landing_track('landing_view',%s)",(VISITOR,)))
        self.assertEqual(self.value('SELECT count(*) FROM landing_events'),501)
    def test_invalid_and_anon_not_limited(self):
        self.auth(None)
        for visitor in ['',None,'anon','not-a-uuid']:
            self.cur.execute("INSERT INTO landing_events(event,visitor_id) SELECT 'landing_view',coalesce(%s,'') FROM generate_series(1,500)",(visitor,))
            self.assertTrue(self.value("SELECT rpc_signup_track('signup_view',%s)",(visitor,)))
        self.auth(ADMIN);self.assertEqual(self.flow()['telas'][0]['chegaram'],0)
    def test_count_failure_fail_open(self):
        # Fault injection in the exact count block, only in this rolled-back local transaction.
        fn=self.value("SELECT pg_get_functiondef('rpc_landing_track(text,text,text,text,text,text,text,text,text,uuid)'::regprocedure)")
        start=fn.index('      SELECT count(*) INTO v_count')
        end=fn.index(';',start)+1
        self.cur.execute(fn[:start]+"      RAISE EXCEPTION 'simulated count failure';"+fn[end:])
        self.auth(None);self.assertTrue(self.value("SELECT rpc_landing_track('landing_view',%s)",(VISITOR,)))
        self.assertEqual(self.value('SELECT count(*) FROM landing_events'),1)
    def test_count_canceled_still_records(self):
        fn=self.value("SELECT pg_get_functiondef('rpc_signup_track(text,text,text,text,text,text,text,text,uuid)'::regprocedure)")
        start=fn.index('      SELECT count(*) INTO v_count');end=fn.index(';',start)+1
        self.cur.execute(fn[:start]+"      RAISE EXCEPTION 'simulated cancellation' USING ERRCODE='57014';"+fn[end:])
        self.auth(None);self.assertTrue(self.value("SELECT rpc_signup_track('signup_view',%s)",(VISITOR,)))
        self.assertEqual(self.value('SELECT count(*) FROM landing_events'),1)
    def test_link_cascade(self):
        self.profile();self.cur.execute('DELETE FROM profiles WHERE user_id=%s',(USER,))
        self.assertEqual(self.value('SELECT count(*) FROM visitor_accounts'),0)
    def test_local_planner_configuration(self):
        self.assertIn('enable_nestloop=off',self.value("SELECT proconfig FROM pg_proc WHERE proname='admin_fluxo_telas'"))
    def test_email_progress(self):
        self.event();self.profile();self.event('signup_view',age='50 minutes');self.event('plans_view',age='30 minutes');self.subscription('pending')
        d=self.flow();self.assertEqual([x['chegaram'] for x in d['telas']],[1]*5);self.assertEqual(d['pagaram'],0)
    def test_google_account(self):
        self.event();self.profile(google=True);self.event('signup_google_click',age='45 minutes');self.event('plans_view',age='30 minutes')
        d=self.flow();self.assertEqual(d['qualidade']['pelo_google'],1);self.assertEqual(d['telas'][2]['chegaram'],1)
    def test_two_browsers_one_person_device_of_first(self):
        self.event(device='mobile');self.profile();other=str(uuid4());self.event(visitor=other,age='50 minutes',device='desktop')
        self.cur.execute("INSERT INTO visitor_accounts(visitor_id,user_id,source) VALUES(%s,%s,'rpc')",(other,USER))
        self.event('plans_view',visitor=other,age='20 minutes')
        self.assertEqual(self.flow()['telas'][0]['chegaram'],1);self.assertEqual(self.flow('desktop')['telas'][0]['chegaram'],0);self.assertEqual(self.flow('mobile')['telas'][3]['chegaram'],1)
    def test_shared_device_first_new_account_no_merging(self):
        self.event();self.profile();second=str(uuid4());self.profile(second)
        self.assertEqual(self.flow()['qualidade']['visitantes_com_varias_contas'],1)
        self.assertEqual(self.flow()['qualidade']['contas_ligadas'],1)
    def test_repeat_and_previsit_events(self):
        self.event();self.event(age='20 minutes');self.event('plans_view',age='2 hours')
        d=self.flow();self.assertEqual(d['telas'][0]['chegaram'],1);self.assertEqual(d['telas'][3]['chegaram'],0)
    def test_old_customer(self):
        self.event();self.profile(old=True);self.assertEqual(self.flow()['telas'][0]['chegaram'],0)
    def test_admin_robot_internal(self):
        self.event(visitor=str(uuid4()),trafego='automatico');self.event(visitor=str(uuid4()),trafego='interno')
        self.event();self.profile();self.cur.execute('UPDATE profiles SET is_admin=true WHERE user_id=%s',(USER,))
        d=self.flow();self.assertEqual(d['telas'][0]['chegaram'],0);self.assertEqual(d['qualidade']['robos'],1);self.assertEqual(d['qualidade']['internos'],1)
    def test_paid_canceled_refunded_preserved(self):
        for status in ['active','cancelled','refunded','expired']:
            with self.subTest(status=status):
                self.cur.execute('SAVEPOINT scenario');self.event();self.profile();self.subscription(status);self.paid_event(amount=None)
                d=self.flow();self.assertEqual(d['pagaram'],1);self.assertEqual(d['reembolsaram'],int(status=='refunded'));self.cur.execute('ROLLBACK TO scenario')
    def test_not_paid_failed_blocked_sandbox_courtesy_renewal(self):
        for status,provider,event,err,cycle in [('pending','validapay','subscription.created',None,1),('active','validapay','subscription.activated','blocked_cancelled_subscription',1),('expired','validapay','subscription.renewed',None,2),('active','sandbox','subscription.activated',None,1),('active','manual','subscription.activated',None,1),('active','validapay','subscription.activated','charge_not_paid:BLOCKED',1)]:
            with self.subTest(status=status,provider=provider,event=event):
                self.cur.execute('SAVEPOINT scenario');self.event();self.profile();self.subscription(status,provider=provider);self.paid_event(event=event,error=err,cycle=cycle)
                self.assertEqual(self.flow()['pagaram'],0);self.cur.execute('ROLLBACK TO scenario')
    def test_payment_deduplication_and_status_reserve(self):
        self.event();self.profile();self.subscription();self.paid_event();self.paid_event()
        self.assertEqual(self.flow()['pagaram'],1);self.assertEqual(self.flow()['qualidade']['assinaturas_pagas'],1)
    def test_test_payload_cannot_use_status_reserve(self):
        self.event();self.profile();self.subscription();self.paid_event()
        self.cur.execute("UPDATE validapay_webhook_events SET payload=payload || '{\"test\":true}'::jsonb")
        self.assertEqual(self.flow()['pagaram'],0)
    def test_zero_amount_and_duplicate_contract_excluded(self):
        self.event();self.profile();sid=self.subscription(amount=0)
        self.assertEqual(self.flow()['pagaram'],0)
        self.cur.execute('UPDATE subscriptions SET amount=40,duplicate_of_subscription_id=%s WHERE id=%s',(str(uuid4()),sid))
        self.paid_event();self.assertEqual(self.flow()['pagaram'],0)
    def test_refund_confirmed_event_preserved(self):
        self.event();self.profile();self.subscription('cancelled');self.paid_event()
        self.paid_event(event='refund.confirmed',status='CONFIRMED')
        self.assertEqual(self.flow()['reembolsaram'],1)
    def test_shared_device_old_account_excludes_visit(self):
        self.event();self.profile();self.profile(str(uuid4()),old=True)
        self.assertEqual(self.flow()['telas'][0]['chegaram'],0)
    def test_progress_after_period_end(self):
        self.event();self.profile();self.event('plans_view',age='10 minutes')
        d=self.value("SELECT admin_fluxo_telas(now()-interval '1 day',now()-interval '50 minutes')")
        self.assertEqual(d['telas'][3]['chegaram'],1)
    def test_empty_and_unknown_stage(self):
        self.assertEqual(self.flow()['telas'][0]['chegaram'],0)
        with self.assertRaises(psycopg2.Error):self.flow(telas=['landing','unknown'])
    def test_access_denied_common_and_anon(self):
        for role,user in [('authenticated',USER),('anon',None)]:
            self.cur.execute('SAVEPOINT rolecase');self.auth(user);self.cur.execute('SET LOCAL ROLE '+role)
            with self.assertRaises(psycopg2.Error): self.flow()
            self.cur.execute('ROLLBACK TO rolecase')
    def test_visitor_rls_admin_only(self):
        self.profile();self.cur.execute('SET LOCAL ROLE authenticated');self.auth(ADMIN)
        self.assertEqual(self.value('SELECT count(*) FROM visitor_accounts'),1);self.auth(USER)
        self.assertEqual(self.value('SELECT count(*) FROM visitor_accounts'),0)
        with self.assertRaises(psycopg2.Error):self.cur.execute("INSERT INTO visitor_accounts VALUES(%s,%s,now(),'forged')",(str(uuid4()),USER))
    def test_rastreio_equivalence_all_rows_burst_boundaries(self):
        for i,age in enumerate(['1 hour','1 hour 30 seconds','1 hour 90 seconds','2 hours']):self.event(visitor=str(uuid4()),age=age,device='desktop')
        self.event(trafego='interno');self.event(visitor=str(uuid4()),trafego='automatico')
        self.assertTrue(self.value("SELECT admin_rastreio_visitas(now()-interval '1 day',now())=original_rastreio(now()-interval '1 day',now())"))
    def stage(self,data,name): return next(s for s in data['telas'] if s['id']==name)
    def test_email_typed_then_left_after_first_form_view(self):
        self.event('signup_form_view',visitor=str(uuid4()),age='50 minutes')
        self.event();self.event('signup_view',age='45 minutes');self.event('signup_start',age='40 minutes')
        d=self.flow()
        self.assertEqual([s['chegaram'] for s in d['telas']],[1,1,0,0,0])
        self.assertEqual(self.stage(d,'email')['sairam'],1)
        self.assertEqual(self.stage(d,'email')['vistas'],1)
        self.assertEqual(self.stage(d,'conta')['vistas'],0)
    def test_email_typed_then_left_before_first_form_view(self):
        self.event();self.event('signup_view',age='45 minutes');self.event('signup_start',age='40 minutes')
        self.event('signup_form_view',visitor=str(uuid4()),age='30 minutes')
        d=self.flow()
        self.assertEqual([s['chegaram'] for s in d['telas']],[1,1,1,0,0])
        self.assertEqual(self.stage(d,'conta')['sairam'],1);self.assertEqual(self.stage(d,'conta')['vistas'],1)
    def test_email_typed_without_any_real_form_view(self):
        self.event();self.event('signup_start',age='40 minutes')
        self.assertEqual(self.stage(self.flow(),'conta')['chegaram'],1)
        for trafego in ['interno','automatico']: self.event('signup_form_view',visitor=str(uuid4()),age='50 minutes',trafego=trafego)
        self.assertEqual(self.stage(self.flow(),'conta')['chegaram'],1)
        self.event('signup_form_view',visitor=str(uuid4()),age='50 minutes',trafego=None)
        self.assertEqual(self.stage(self.flow(),'conta')['chegaram'],0)
    def test_other_account_evidence_always_counts(self):
        for proof in ['signup_form_view','signup_submit','signup_success','account']:
            with self.subTest(proof=proof):
                self.cur.execute('SAVEPOINT scenario')
                self.event('signup_form_view',visitor=str(uuid4()),age='50 minutes');self.event()
                self.event('signup_start',age='45 minutes')
                self.profile() if proof=='account' else self.event(proof,age='40 minutes')
                self.assertEqual(self.stage(self.flow(),'conta')['chegaram'],1)
                self.assertEqual(self.stage(self.flow(),'conta')['vistas'],1);self.cur.execute('ROLLBACK TO scenario')
    def test_account_measurement_start_ignores_signup_start(self):
        self.event('signup_start',age='3 hours');self.event('signup_submit',age='2 hours')
        d=self.flow();self.cur.execute("SELECT (%s::timestamptz=now()-interval '2 hours'),(%s::timestamptz=now()-interval '3 hours')",(self.stage(d,'conta')['medicao_desde'],self.stage(d,'email')['medicao_desde']))
        self.assertEqual(self.cur.fetchone(),(True,True))
    def test_user_without_profile_event_is_recorded(self):
        self.auth(USER)
        for name,event in [('rpc_landing_track','landing_view'),('rpc_signup_track','signup_success')]:
            with self.subTest(rpc=name):
                self.assertTrue(self.value('SELECT '+name+'(%s,%s)',(event,VISITOR)))
                self.assertEqual(self.value('SELECT count(*) FROM landing_events WHERE event=%s AND user_id=%s',(event,USER)),1)
        self.assertEqual(self.value('SELECT count(*) FROM visitor_accounts'),0)
    # ── Todas as telas da lousa (02/01/2027) ──
    TODAS=['landing','email','conta','boas-vindas','quiz-nome','quiz-mercadoLivre','guia-mercado-livre','quiz-nicho','inicio','catalogo','produto','publicar-detalhes','publicar-revisao','planos','pagamento','publicar-conexao','publicar-final']
    def quiz(self,event,age,detail=None,device='mobile'):
        self.cur.execute("INSERT INTO landing_events(event,visitor_id,created_at,device,trafego,user_id,detail) VALUES(%s,%s,now()-%s::interval,%s,'real',%s,%s)",(event,VISITOR,age,device,USER,detail))
    def page(self,path,age): self.cur.execute("INSERT INTO user_page_views(user_id,path,viewed_at) VALUES(%s,%s,now()-%s::interval)",(USER,path,age))
    def mob(self,name,age,detail=None): self.cur.execute("INSERT INTO mobile_home_events(user_id,event_name,detail,created_at) VALUES(%s,%s,%s,now()-%s::interval)",(USER,name,detail,age))
    def todas(self):
        d=self.value("SELECT admin_fluxo_telas(now()-interval '1 day',now(),NULL,%s)",(self.TODAS,))
        t={s['id']:s for s in d['telas']}
        self.assertEqual([s['id'] for s in d['telas']],self.TODAS)
        for s in d['telas']: self.assertEqual(s['chegaram'],s['passaram']+s['sairam'],s)
        pre=self.TODAS[:self.TODAS.index('pagamento')+1]
        self.assertEqual(sum(t[i]['sairam'] for i in pre)+d['pagaram'],t['landing']['chegaram'])
        return d,t
    def chegou(self,t): return [i for i in self.TODAS if t[i]['chegaram']]
    def saiu(self,t): return [i for i in self.TODAS if t[i]['sairam']]
    def test_todas_quiz_abandonado_nao_conta_o_painel_coberto(self):
        self.event();self.profile();self.page('/dashboard','39 minutes');self.quiz('onboarding_view','39 minutes')
        self.quiz('onboarding_question_view','38 minutes','nome');self.page('/dashboard/catalogo','37 minutes')
        _,t=self.todas()
        self.assertEqual(self.chegou(t),['landing','email','conta','boas-vindas','quiz-nome']);self.assertEqual(self.saiu(t),['quiz-nome'])
    def test_todas_quiz_completo_ate_o_produto(self):
        self.event();self.profile();self.quiz('onboarding_view','39 minutes')
        for i,q in enumerate(['nome','mercadoLivre','nicho']): self.quiz('onboarding_question_view',f'{38-i} minutes',q)
        self.quiz('onboarding_ml_guide','37 minutes');self.quiz('onboarding_complete','35 minutes')
        self.page('/dashboard/catalogo','34 minutes');self.page('/dashboard/catalogo/abc','33 minutes')
        _,t=self.todas()
        self.assertEqual(self.chegou(t),self.TODAS[:11]);self.assertEqual(self.saiu(t),['produto'])
    def test_todas_quem_pula_o_quiz_nao_viu_as_perguntas(self):
        for device,fim in [('desktop','catalogo'),('mobile','inicio')]:
            with self.subTest(device=device):
                self.cur.execute('SAVEPOINT c');self.event();self.profile();self.quiz('onboarding_view','39 minutes')
                self.quiz('onboarding_skip','38 minutes','ver_catalogo',device)
                if device=='desktop': self.page('/dashboard/catalogo','38 minutes')
                _,t=self.todas()
                self.assertEqual(self.chegou(t),['landing','email','conta','boas-vindas',fim]);self.assertEqual(t['boas-vindas']['passaram'],1)
                self.cur.execute('ROLLBACK TO c')
    def test_todas_sem_quiz_as_paginas_contam(self):
        self.event();self.profile();self.page('/dashboard','39 minutes');self.page('/dashboard/catalogo','38 minutes')
        _,t=self.todas();self.assertEqual(self.saiu(t),['catalogo']);self.assertEqual(t['inicio']['passaram'],1);self.assertEqual(t['boas-vindas']['chegaram'],0)
    def test_todas_publicar_sem_plano_ate_os_planos(self):
        self.event();self.profile();self.mob('import_flow_open','30 minutes');self.mob('import_flow_step','30 minutes','1');self.mob('import_flow_step','29 minutes','3')
        self.event('plans_view',age='28 minutes',u=USER)
        _,t=self.todas();self.assertEqual(self.saiu(t),['planos'])
        for i in ['publicar-detalhes','publicar-revisao']: self.assertEqual((t[i]['chegaram'],t[i]['passaram']),(1,1))
        self.assertEqual(t['publicar-conexao']['chegaram'],0)
    def test_todas_antes_do_corte_publicar_abria_os_planos(self):
        fn=self.value("SELECT pg_get_functiondef('admin_fluxo_telas(timestamptz,timestamptz,text,text[])'::regprocedure)")
        self.cur.execute(fn.replace("'2027-01-02 05:30:00+00'","'2999-01-01 00:00:00+00'"))
        self.event();self.profile();self.mob('import_flow_open','30 minutes')
        _,t=self.todas();self.assertEqual(t['publicar-detalhes']['chegaram'],0);self.assertEqual(self.saiu(t),['conta'])
    def test_todas_depois_de_pagar(self):
        casos=[([], [], 0),([('import_flow_step','2')],['publicar-conexao'],0),([('import_flow_step','2'),('import_flow_step','3')],['publicar-final'],0),
               ([('import_flow_step','2'),('import_flow_step','3'),('publish_result','success')],[],1),([('import_flow_step','3'),('publish_result','error')],['publicar-final'],0)]
        for eventos,sairam,publicaram in casos:
            with self.subTest(eventos=eventos):
                self.cur.execute('SAVEPOINT c');self.event();self.profile();self.subscription();self.paid_event()
                for n,(nome,detalhe) in enumerate(eventos): self.mob(nome,f'{10-n} minutes',detalhe)
                d,t=self.todas()
                self.assertEqual(d['pagaram'],1);self.assertEqual(t['pagamento']['passaram'],1);self.assertEqual(self.saiu(t),sairam);self.assertEqual(d['publicaram'],publicaram)
                self.assertEqual(t['publicar-detalhes']['chegaram'],0);self.cur.execute('ROLLBACK TO c')
    def test_todas_duas_pessoas_e_aparelho(self):
        self.event();self.profile();self.quiz('onboarding_view','39 minutes');self.event(visitor=str(uuid4()),device='desktop')
        _,t=self.todas();self.assertEqual(t['landing']['chegaram'],2);self.assertEqual(t['landing']['sairam'],1);self.assertEqual(t['boas-vindas']['sairam'],1)
    def test_todas_cinco_telas_antigas_iguais(self):
        self.event();self.profile();self.quiz('onboarding_view','39 minutes');self.event('plans_view',age='20 minutes',u=USER)
        d=self.flow();self.assertEqual([x['chegaram'] for x in d['telas']],[1,1,1,1,0])
    def test_todas_lista_recusada(self):
        for telas in [['landing','quiz-'],['landing',"quiz-a'b"],['landing','painel']]:
            self.cur.execute('SAVEPOINT c')
            with self.assertRaises(psycopg2.Error): self.value("SELECT admin_fluxo_telas(now()-interval '1 day',now(),NULL,%s)",(telas,))
            self.cur.execute('ROLLBACK TO c')
    def test_permissions_and_planner_preserved(self):
        q="SELECT has_function_privilege(%s,oid,'EXECUTE') FROM pg_proc WHERE proname=%s"
        for role,name,ok in [('anon','rpc_landing_track',True),('anon','rpc_signup_track',True),('authenticated','rpc_signup_track',True),('authenticated','admin_fluxo_telas',True),('anon','admin_fluxo_telas',False)]:
            self.assertEqual(self.value(q,(role,name)),ok)
    def test_only_one_rpc_signature(self):
        self.assertEqual(self.value("SELECT count(*) FROM pg_proc WHERE proname='rpc_landing_track'"),1)
        self.assertEqual(self.value("SELECT count(*) FROM pg_proc WHERE proname='rpc_signup_track'"),1)

if __name__=='__main__': unittest.main(verbosity=2)
