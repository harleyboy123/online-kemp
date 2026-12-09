ALTER FUNCTION public.kemps_action(text,text,jsonb) RENAME TO kemps_action_core;
REVOKE ALL ON FUNCTION public.kemps_action_core(text,text,jsonb) FROM authenticated, PUBLIC, anon;
CREATE FUNCTION public.kemps_action(c text DEFAULT NULL, action text DEFAULT 'read', args jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE result jsonb; s jsonb; p jsonb; i int; changed boolean=false; stamp numeric=extract(epoch FROM now()); BEGIN
 result=public.kemps_action_core(c,action,args);
 IF action='pulse' AND (result->>'host')::boolean AND result->>'phase'='playing' THEN
 c=result->>'code'; SELECT state INTO s FROM public.kemps_rooms WHERE code=c FOR UPDATE; p=s->'players';
 FOR i IN 0..jsonb_array_length(p)-1 LOOP
 IF (p->i->>'bot')::boolean AND public.kemps_four(p->i->'hand') AND stamp-COALESCE((p->i->>'signalAt')::numeric,0)>7 THEN
 p=jsonb_set(p,ARRAY[i::text,'signalAt'],to_jsonb(stamp)); s=jsonb_set(s,'{messages}',s->'messages'||jsonb_build_array(jsonb_build_object('name',p->i->>'name','text','😉','team',-1,'time',stamp))); changed=true;
 END IF; END LOOP;
 IF changed THEN s=jsonb_set(s,'{players}',p); IF jsonb_array_length(s->'messages')>60 THEN s=jsonb_set(s,'{messages}',s->'messages'-0); END IF; UPDATE public.kemps_rooms SET state=s,updated_at=now() WHERE code=c; UPDATE public.kemps_versions SET version=version+1 WHERE code=c; result=public.kemps_action_core(c,'read','{}'); END IF;
 END IF; RETURN result; END $$;
REVOKE ALL ON FUNCTION public.kemps_action(text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kemps_action(text,text,jsonb) TO authenticated;