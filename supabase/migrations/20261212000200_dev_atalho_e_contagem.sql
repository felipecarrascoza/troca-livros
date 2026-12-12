-- Troca-Livros: atalho entre o site normal e a aba de devs, e contas de dev fora das contagens.
--
-- Os devs usam contas @alunos.g12.br normais (para também trocar livros). Quem é dev é decidido
-- na tabela public.devs, e SÓ o servidor responde (esconder o link não protege nada).

-- Diz se um usuário é dev. Interna: ninguém chama pela API (só as funções abaixo).
create or replace function public.eh_dev(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.devs d where d.user_id = uid);
$$;

revoke execute on function public.eh_dev(uuid) from public, anon, authenticated;

-- "Eu sou dev?" Responde só sobre quem está perguntando (serve para mostrar o atalho no site).
create or replace function public.sou_dev()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.eh_dev((select auth.uid()));
$$;

revoke execute on function public.sou_dev() from public, anon;
grant execute on function public.sou_dev() to authenticated;

-- dev_resumo(): igual à anterior, mas as contas de dev não entram nas contagens de alunos.
create or replace function public.dev_resumo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_dev();
  return jsonb_build_object(
    'gerado_em', now(),
    'contas', (select count(*) from public.perfis p where not public.eh_dev(p.id)),
    'perfis_completos', (select count(*) from public.perfis p where p.nome is not null and not public.eh_dev(p.id)),
    'ultimo_cadastro_em', (select max(p.criado_em) from public.perfis p where not public.eh_dev(p.id)),
    'cadastros_por_dia', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', d, 'total', n) order by d), '[]'::jsonb)
      from (select p.criado_em::date d, count(*) n from public.perfis p
            where p.criado_em >= now() - interval '14 days' and not public.eh_dev(p.id) group by 1) s),
    'por_ano', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', case when n < 5 then null else n end, 'poucos', n < 5) order by g), '[]'::jsonb)
      from (select p.ano g, count(*) n from public.perfis p where p.ano is not null and not public.eh_dev(p.id) group by 1) s),
    'por_programa', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', case when n < 5 then null else n end, 'poucos', n < 5) order by g), '[]'::jsonb)
      from (select p.programa g, count(*) n from public.perfis p where p.programa is not null and not public.eh_dev(p.id) group by 1) s),
    'por_periodo', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', case when n < 5 then null else n end, 'poucos', n < 5) order by g), '[]'::jsonb)
      from (select p.periodo g, count(*) n from public.perfis p where p.periodo is not null and not public.eh_dev(p.id) group by 1) s),
    'livros', (select count(*) from public.livros),
    'livros_por_fonte', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', fonte, 'total', n) order by fonte), '[]'::jsonb)
      from (select fonte, count(*) n from public.livros group by 1) s),
    'exemplares', (select count(*) from public.exemplares),
    'exemplares_disponiveis', (select count(*) from public.exemplares where disponivel),
    'exemplares_por_oferta', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', oferta, 'total', n) order by oferta), '[]'::jsonb)
      from (select oferta, count(*) n from public.exemplares group by 1) s)
  );
end;
$$;


revoke execute on function public.dev_resumo() from public, anon;
grant execute on function public.dev_resumo() to authenticated;
