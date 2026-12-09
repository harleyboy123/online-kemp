CREATE TABLE public.kemps_rooms(code text PRIMARY KEY, host uuid NOT NULL, state jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.kemps_rooms TO service_role;
ALTER TABLE public.kemps_rooms ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.kemps_versions(code text PRIMARY KEY REFERENCES public.kemps_rooms(code), version bigint NOT NULL DEFAULT 0);
GRANT SELECT ON public.kemps_versions TO authenticated;
GRANT ALL ON public.kemps_versions TO service_role;
ALTER TABLE public.kemps_versions ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.kemps_member(c text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS(SELECT 1 FROM public.kemps_rooms WHERE code=c AND state->'members' ? auth.uid()::text) $$;
REVOKE ALL ON FUNCTION public.kemps_member(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kemps_member(text) TO authenticated;
CREATE POLICY "Members receive room updates" ON public.kemps_versions FOR SELECT TO authenticated USING(public.kemps_member(code));
ALTER PUBLICATION supabase_realtime ADD TABLE public.kemps_versions;
CREATE FUNCTION public.kemps_four(h jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT jsonb_array_length(h)=4 AND (SELECT count(DISTINCT (value::int % 13)) FROM jsonb_array_elements_text(h))=1 $$;
CREATE FUNCTION public.kemps_deal(s jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$ DECLARE d jsonb; p jsonb; n int; i int; BEGIN n=(s->>'capacity')::int; SELECT jsonb_agg(x ORDER BY random()) INTO d FROM generate_series(0,51) x; p=s->'players'; FOR i IN 0..n-1 LOOP p=jsonb_set(p,ARRAY[i::text,'hand'],(SELECT jsonb_agg(value ORDER BY ordinality) FROM jsonb_array_elements(d) WITH ORDINALITY WHERE ordinality BETWEEN i*4+1 AND i*4+4)); END LOOP; s=jsonb_set(s,'{players}',p); s=jsonb_set(s,'{center}',(SELECT jsonb_agg(value ORDER BY ordinality) FROM jsonb_array_elements(d) WITH ORDINALITY WHERE ordinality BETWEEN n*4+1 AND n*4+4)); s=jsonb_set(s,'{deck}',COALESCE((SELECT jsonb_agg(value ORDER BY ordinality) FROM jsonb_array_elements(d) WITH ORDINALITY WHERE ordinality>n*4+4),'[]')); RETURN s || jsonb_build_object('phase','playing','round',(s->>'round')::int+1,'passes','[]'::jsonb,'discard','[]'::jsonb,'lastSwap',extract(epoch FROM now()),'summary',null); END $$;
REVOKE ALL ON FUNCTION public.kemps_four(jsonb), public.kemps_deal(jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.kemps_action(c text DEFAULT NULL, action text DEFAULT 'read', args jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u text=auth.uid()::text; r public.kemps_rooms; s jsonb; p jsonb; outp jsonb='[]'; msgs jsonb='[]'; pl jsonb; i int; me int=-1; n int; teams int; target int; hi int; ci int; hc jsonb; cc jsonb; valid boolean; delta int; score int; d jsonb; txt text; changed boolean=false; stamp numeric=extract(epoch FROM now());
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Sign in to play with friends'; END IF;
 IF action='create' THEN
 n=COALESCE((args->>'capacity')::int,4); IF n NOT IN (4,6) THEN RAISE EXCEPTION 'Choose 4 or 6 players'; END IF;
 target=COALESCE((args->>'target')::int,4); IF target<1 OR target>12 THEN RAISE EXCEPTION 'Target must be 1–12'; END IF;
 c=upper(substr(replace(gen_random_uuid()::text,'-',''),1,6)); p='[]'; FOR i IN 0..n-1 LOOP p=p||jsonb_build_array(jsonb_build_object('name',CASE WHEN i=0 THEN left(COALESCE(NULLIF(args->>'name',''),'Player'),20) ELSE 'Open seat' END,'user',CASE WHEN i=0 THEN u ELSE '' END,'bot',false,'hand','[]'::jsonb,'seen',stamp)); END LOOP;
 s=jsonb_build_object('capacity',n,'target',target,'phase','lobby','round',0,'players',p,'members',jsonb_build_array(u),'center','[]'::jsonb,'deck','[]'::jsonb,'discard','[]'::jsonb,'scores',CASE WHEN n=4 THEN '[0,0]'::jsonb ELSE '[0,0,0]'::jsonb END,'passes','[]'::jsonb,'messages','[]'::jsonb,'lastSwap',stamp);
 INSERT INTO public.kemps_rooms(code,host,state) VALUES(c,auth.uid(),s); INSERT INTO public.kemps_versions(code) VALUES(c); END IF;
 SELECT * INTO r FROM public.kemps_rooms WHERE code=upper(c) FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Room not found. Check your code.'; END IF; c=r.code; s=r.state; n=(s->>'capacity')::int; teams=n/2; p=s->'players';
 IF action='join' AND NOT s->'members' ? u THEN s=jsonb_set(s,'{members}',s->'members'||jsonb_build_array(u)); changed=true; END IF;
 IF NOT s->'members' ? u THEN RAISE EXCEPTION 'Join this room first'; END IF;
 FOR i IN 0..n-1 LOOP IF p->i->>'user'=u THEN me=i; END IF; END LOOP;
 IF action='seat' THEN IF s->>'phase'<>'lobby' THEN RAISE EXCEPTION 'Seats are locked during a match'; END IF; i=(args->>'seat')::int; IF i<0 OR i>=n OR (p->i->>'user'<>'' AND i<>me AND NOT (p->i->>'bot')::boolean) THEN RAISE EXCEPTION 'This seat is taken'; END IF; IF me>=0 THEN p=jsonb_set(p,ARRAY[me::text],jsonb_build_object('name','Open seat','user','','bot',false,'hand','[]'::jsonb,'seen',stamp)); END IF; p=jsonb_set(p,ARRAY[i::text],jsonb_build_object('name',left(COALESCE(NULLIF(args->>'name',''),'Player'),20),'user',u,'bot',false,'hand','[]'::jsonb,'seen',stamp)); me=i; changed=true; END IF;
 IF action='bots' THEN IF r.host<>auth.uid() OR s->>'phase'<>'lobby' THEN RAISE EXCEPTION 'Only the host can fill lobby seats'; END IF; FOR i IN 0..n-1 LOOP IF p->i->>'user'='' THEN p=jsonb_set(p,ARRAY[i::text],jsonb_build_object('name',(ARRAY['Milo','Cleo','Jules','Remy','Luna','Finn'])[i+1],'user','bot-'||i,'bot',true,'hand','[]'::jsonb,'seen',stamp)); END IF; END LOOP; changed=true; END IF;
 s=jsonb_set(s,'{players}',p);
 IF action='start' THEN IF r.host<>auth.uid() THEN RAISE EXCEPTION 'Only the host can start a round'; END IF; IF s->>'phase' NOT IN ('lobby','summary') THEN RAISE EXCEPTION 'Match already started'; END IF; FOR i IN 0..n-1 LOOP IF p->i->>'user'='' THEN RAISE EXCEPTION 'Fill all seats before starting'; END IF; END LOOP; s=public.kemps_deal(s); p=s->'players'; changed=true; END IF;
 IF action IN ('swap','pass','kemps','counter') THEN IF me<0 OR s->>'phase'<>'playing' THEN RAISE EXCEPTION 'Take a seat and wait for the round'; END IF; END IF;
 IF action='swap' THEN hi=(args->>'hand')::int; ci=(args->>'center')::int; IF hi IS NULL OR ci IS NULL OR hi<0 OR hi>3 OR ci<0 OR ci>3 THEN RAISE EXCEPTION 'Select two cards'; END IF; hc=p->me->'hand'->hi; cc=s->'center'->ci; IF cc IS DISTINCT FROM args->'expected' OR hc IS DISTINCT FROM args->'expectedHand' THEN RAISE EXCEPTION 'That card was just swapped. Pick again.'; END IF; p=jsonb_set(p,ARRAY[me::text,'hand',hi::text],cc); s=jsonb_set(s,ARRAY['center',ci::text],hc); s=s||jsonb_build_object('passes','[]'::jsonb,'lastSwap',stamp); changed=true; END IF;
 IF action='pass' THEN IF NOT s->'passes' @> jsonb_build_array(me) THEN s=jsonb_set(s,'{passes}',s->'passes'||jsonb_build_array(me)); changed=true; END IF; END IF;
 IF action='pulse' AND me>=0 THEN p=jsonb_set(p,ARRAY[me::text,'seen'],to_jsonb(stamp)); changed=true;
 IF s->>'phase'='playing' AND r.host=auth.uid() THEN FOR i IN 0..n-1 LOOP IF (p->i->>'bot')::boolean THEN
 SELECT (value::int%13) INTO target FROM jsonb_array_elements_text(p->i->'hand') GROUP BY (value::int%13) ORDER BY count(*) DESC, random() LIMIT 1;
 SELECT (ordinality-1)::int INTO ci FROM jsonb_array_elements_text(s->'center') WITH ORDINALITY WHERE value::int%13=target ORDER BY random() LIMIT 1;
 SELECT (ordinality-1)::int INTO hi FROM jsonb_array_elements_text(p->i->'hand') WITH ORDINALITY WHERE value::int%13<>target ORDER BY random() LIMIT 1;
 IF ci IS NOT NULL AND hi IS NOT NULL THEN hc=p->i->'hand'->hi; p=jsonb_set(p,ARRAY[i::text,'hand',hi::text],s->'center'->ci); s=jsonb_set(s,ARRAY['center',ci::text],hc); s=s||jsonb_build_object('passes','[]'::jsonb,'lastSwap',stamp); END IF;
 IF public.kemps_four(p->((i+teams)%n)->'hand') AND random()<.18 THEN action='kemps'; me=i; EXIT; END IF;
 END IF; END LOOP; END IF; END IF;
 IF s->>'phase'='playing' AND (jsonb_array_length(s->'passes') >= (SELECT count(*) FROM jsonb_array_elements(p) x WHERE NOT (x->>'bot')::boolean) OR (action='pulse' AND stamp-(s->>'lastSwap')::numeric>18)) THEN
 d=s->'deck'; s=jsonb_set(s,'{discard}',s->'discard'||s->'center'); IF jsonb_array_length(d)<4 THEN SELECT jsonb_agg(value ORDER BY random()) INTO d FROM jsonb_array_elements(d||s->'discard'); s=jsonb_set(s,'{discard}','[]'); END IF; s=jsonb_set(s,'{center}',(SELECT jsonb_agg(value ORDER BY ordinality) FROM jsonb_array_elements(d) WITH ORDINALITY WHERE ordinality<=4)); s=jsonb_set(s,'{deck}',COALESCE((SELECT jsonb_agg(value ORDER BY ordinality) FROM jsonb_array_elements(d) WITH ORDINALITY WHERE ordinality>4),'[]')); s=s||jsonb_build_object('passes','[]'::jsonb,'lastSwap',stamp); changed=true;
 END IF;
 IF action IN ('kemps','counter') THEN valid=false; IF action='kemps' THEN valid=public.kemps_four(p->((me+teams)%n)->'hand'); ELSE target=(args->>'target')::int; IF target IS NULL OR target<0 OR target>=n OR target%teams=me%teams THEN RAISE EXCEPTION 'Choose an opponent'; END IF; valid=public.kemps_four(p->target->'hand'); END IF;
 delta=CASE WHEN valid THEN 1 ELSE -1 END; score=(s->'scores'->>(me%teams))::int+delta; s=jsonb_set(s,ARRAY['scores',(me%teams)::text],to_jsonb(score)); s=s||jsonb_build_object('phase',CASE WHEN score >= (s->>'target')::int THEN 'finished' ELSE 'summary' END,'summary',jsonb_build_object('caller',p->me->>'name','call',action,'valid',valid,'delta',delta,'team',me%teams)); changed=true;
 END IF;
 IF action IN ('chat','emote') THEN IF me<0 THEN RAISE EXCEPTION 'Take a seat to chat'; END IF; txt=left(trim(args->>'text'),160); IF txt IS NOT NULL AND length(txt)>0 THEN s=jsonb_set(s,'{messages}',s->'messages'||jsonb_build_array(jsonb_build_object('name',p->me->>'name','text',txt,'team',CASE WHEN args->>'scope'='team' THEN me%teams ELSE -1 END,'time',stamp))); IF jsonb_array_length(s->'messages')>60 THEN s=jsonb_set(s,'{messages}',s->'messages'-0); END IF; changed=true; END IF; END IF;
 s=jsonb_set(s,'{players}',p); IF changed THEN UPDATE public.kemps_rooms SET state=s,updated_at=now() WHERE code=c; UPDATE public.kemps_versions SET version=version+1 WHERE code=c; END IF;
 me=-1; FOR i IN 0..n-1 LOOP IF p->i->>'user'=u THEN me=i; END IF; END LOOP;
 FOR i IN 0..n-1 LOOP pl=p->i; outp=outp||jsonb_build_array((pl-'user'-'hand')||jsonb_build_object('seat',i,'team',i%teams,'count',jsonb_array_length(pl->'hand'),'online',(pl->>'bot')::boolean OR stamp-COALESCE((pl->>'seen')::numeric,0)<30,'hand',CASE WHEN i=me OR s->>'phase' IN ('summary','finished') THEN pl->'hand' ELSE '[]'::jsonb END)); END LOOP;
 SELECT COALESCE(jsonb_agg(value ORDER BY ordinality),'[]') INTO msgs FROM jsonb_array_elements(s->'messages') WITH ORDINALITY WHERE (value->>'team')::int=-1 OR (me>=0 AND (value->>'team')::int=me%teams);
 RETURN (s-'deck'-'discard'-'members'-'players'-'messages')||jsonb_build_object('code',c,'host',r.host=auth.uid(),'me',me,'players',outp,'messages',msgs,'deckCount',jsonb_array_length(s->'deck'));
END $$;
REVOKE ALL ON FUNCTION public.kemps_action(text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kemps_action(text,text,jsonb) TO authenticated;