-- 仅供显式启用 MCP 时执行。由数据库所有者通过 psql 绑定 owner_id 和 reader_role。
-- 使用全新、独立、无其他表权限的登录角色，禁止由运行时账号创建视图。
BEGIN;
CREATE VIEW public.ll_progress_source WITH (security_barrier = true) AS
SELECT m.user_id, jsonb_build_object(
 'schemaVersion', 'mobile-1',
 'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'id', i->>'id', 'kind', i->>'kind', 'hasReading',length(trim(i->>'reading'))>0,
    'archived', i->'archived','disabledModes',i->'disabledModes'))
    FROM jsonb_array_elements(m.payload::jsonb->'items') AS i),'[]'::jsonb),
 'reviews', COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'eventId', r->>'eventId','wordId',r->>'wordId','mode',r->>'mode',
    'reviewedAt',r->>'reviewedAt','rating',r->'rating',
    'after',jsonb_build_object('due',r->'after'->>'due')) ORDER BY n)
    FROM jsonb_array_elements(m.payload::jsonb->'reviews') WITH ORDINALITY AS rows(r,n)),'[]'::jsonb),
 'undos', COALESCE((SELECT jsonb_agg(jsonb_build_object('target',u->>'target'))
    FROM jsonb_array_elements(m.payload::jsonb->'undos') AS u),'[]'::jsonb)
)::text AS payload
FROM public.mobile_study m JOIN public.user_account a ON m.user_id=a.id
WHERE m.user_id=:'owner_id'::uuid AND a.status='ACTIVE' AND NOT a.must_change_password
AND m.payload::jsonb->>'schemaVersion'='mobile-1';
REVOKE ALL ON public.ll_progress_source FROM PUBLIC;
GRANT SELECT ON public.ll_progress_source TO :"reader_role";
COMMIT;
