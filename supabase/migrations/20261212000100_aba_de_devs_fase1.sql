-- Troca-Livros: aba de devs (Fase 1). SÓ NÚMEROS E CHECAGENS, nenhum dado pessoal.
--
-- Como protege os alunos:
--  * A lista de devs (public.devs) não é legível pela API: nenhuma política, nenhuma permissão.
--  * As funções dev_* recusam quem não está na lista (erro 42501), no SERVIDOR.
--    Esconder a página não protege nada: o site é público, quem decide é o banco.
--  * Elas devolvem só somas. Grupos de alunos com menos de 5 pessoas aparecem como
--    "poucos" (sem o número), porque numa escola pequena um número pequeno identifica alguém.
--  * Nada devolve nome, e-mail, senha, token ou IP.

-- ---------- Lista de devs ----------
create table public.devs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);

alter table public.devs enable row level security;
-- sem políticas de propósito: ninguém lê nem altera pela API; só o dono do banco (SQL no painel)
revoke all on public.devs from anon, authenticated;

-- ---------- Funções internas (ninguém chama pela API) ----------
create or replace function public.exigir_dev()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.devs d where d.user_id = (select auth.uid())) then
    raise exception 'Acesso restrito aos devs.' using errcode = '42501';
  end if;
end;
$$;

-- Tenta criar uma conta com este e-mail e DESFAZ em seguida (nada fica salvo).
-- Devolve true se o servidor aceitou o e-mail, false se recusou.
create or replace function public.email_seria_aceito(e text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000',
            'authenticated', 'authenticated', e);
    raise exception 'desfazer' using errcode = 'P0001';
  exception
    when check_violation then return false;
    when sqlstate 'P0001' then return true;
  end;
end;
$$;

-- ---------- Resumo em números ----------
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
    'contas', (select count(*) from public.perfis),
    'perfis_completos', (select count(*) from public.perfis where nome is not null),
    'ultimo_cadastro_em', (select max(criado_em) from public.perfis),
    'cadastros_por_dia', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', d, 'total', n) order by d), '[]'::jsonb)
      from (select criado_em::date d, count(*) n from public.perfis
            where criado_em >= now() - interval '14 days' group by 1) s),
    'por_ano', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', case when n < 5 then null else n end, 'poucos', n < 5) order by g), '[]'::jsonb)
      from (select ano g, count(*) n from public.perfis where ano is not null group by 1) s),
    'por_programa', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', case when n < 5 then null else n end, 'poucos', n < 5) order by g), '[]'::jsonb)
      from (select programa g, count(*) n from public.perfis where programa is not null group by 1) s),
    'por_periodo', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', case when n < 5 then null else n end, 'poucos', n < 5) order by g), '[]'::jsonb)
      from (select periodo g, count(*) n from public.perfis where periodo is not null group by 1) s),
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

-- ---------- Checagens automáticas (verde / vermelho) ----------
create or replace function public.dev_checagens()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  sem_rls text;
  com_anon text;
begin
  perform public.exigir_dev();

  select string_agg(c.relname, ', ') into sem_rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

  select string_agg(c.relname, ', ') into com_anon
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and has_table_privilege('anon', c.oid, 'select,insert,update,delete');

  return jsonb_build_array(
    jsonb_build_object('nome', 'Regras de acesso (RLS) ligadas em todas as tabelas',
      'ok', sem_rls is null, 'detalhe', coalesce('Sem RLS: ' || sem_rls, 'Todas ligadas')),
    jsonb_build_object('nome', 'Quem não fez login não acessa nenhuma tabela',
      'ok', com_anon is null, 'detalhe', coalesce('Com acesso: ' || com_anon, 'Nenhuma tabela aberta')),
    jsonb_build_object('nome', 'E-mail de aluno válido é aceito no cadastro',
      'ok', public.email_seria_aceito('checagem.automatica@alunos.g12.br'),
      'detalhe', 'Teste feito e desfeito no servidor'),
    jsonb_build_object('nome', 'E-mail de professor é recusado',
      'ok', not public.email_seria_aceito('checagem.automatica@santanna.g12.br'),
      'detalhe', 'Fechado por enquanto'),
    jsonb_build_object('nome', 'E-mail fora da escola é recusado',
      'ok', not public.email_seria_aceito('checagem.automatica@gmail.com'),
      'detalhe', 'Teste feito e desfeito no servidor'),
    jsonb_build_object('nome', 'E-mail de aluno sem sobrenome é recusado',
      'ok', not public.email_seria_aceito('checagem@alunos.g12.br'),
      'detalhe', 'Teste feito e desfeito no servidor'),
    jsonb_build_object('nome', 'Período Noturno não é aceito',
      'ok', not exists (select 1 from pg_constraint where conname = 'perfis_periodo_check' and pg_get_constraintdef(oid) like '%Noturno%'),
      'detalhe', 'Só Diurno e Integral'),
    jsonb_build_object('nome', 'A lista de devs não é legível pela API',
      'ok', not has_table_privilege('authenticated', 'public.devs', 'select') and not has_table_privilege('anon', 'public.devs', 'select'),
      'detalhe', 'Só o painel do Supabase altera'),
    jsonb_build_object('nome', 'Quem não fez login não consegue chamar a aba de devs',
      'ok', not has_function_privilege('anon', 'public.dev_resumo()', 'execute')
        and not has_function_privilege('anon', 'public.dev_checagens()', 'execute'),
      'detalhe', 'E quem está logado sem ser dev leva erro 42501')
  );
end;
$$;

-- ---------- Quem pode chamar o quê ----------
revoke execute on function public.exigir_dev() from public, anon, authenticated;
revoke execute on function public.email_seria_aceito(text) from public, anon, authenticated;
revoke execute on function public.dev_resumo() from public, anon;
revoke execute on function public.dev_checagens() from public, anon;
grant execute on function public.dev_resumo() to authenticated;
grant execute on function public.dev_checagens() to authenticated;
