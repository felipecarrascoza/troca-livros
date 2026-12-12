-- Troca-Livros: nomes e detalhes das checagens do painel dos devs passam a vir em inglês.
-- A LÓGICA é a mesma da migração 20261212000400; só os textos mudam.
-- Para voltar aos textos em português, use a função dev_checagens() daquela migração.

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
    jsonb_build_object('nome', 'Row-level security (RLS) is on for every table',
      'ok', sem_rls is null, 'detalhe', coalesce('Without RLS: ' || sem_rls, 'All on')),
    jsonb_build_object('nome', 'Signed-out visitors cannot access any table',
      'ok', com_anon is null, 'detalhe', coalesce('With access: ' || com_anon, 'No open tables')),
    jsonb_build_object('nome', 'A valid student email is accepted at sign-up',
      'ok', public.email_seria_aceito('checagem.automatica@alunos.g12.br'),
      'detalhe', 'Tested and undone on the server'),
    jsonb_build_object('nome', 'A teacher email is rejected',
      'ok', not public.email_seria_aceito('checagem.automatica@santanna.g12.br'),
      'detalhe', 'Closed for now'),
    jsonb_build_object('nome', 'An email outside the school is rejected',
      'ok', not public.email_seria_aceito('checagem.automatica@gmail.com'),
      'detalhe', 'Tested and undone on the server'),
    jsonb_build_object('nome', 'A student email without a surname is rejected',
      'ok', not public.email_seria_aceito('checagem@alunos.g12.br'),
      'detalhe', 'Tested and undone on the server'),
    jsonb_build_object('nome', 'The Night shift is not accepted',
      'ok', not exists (select 1 from pg_constraint where conname = 'perfis_periodo_check' and pg_get_constraintdef(oid) like '%Noturno%'),
      'detalhe', 'Only Daytime and Full-time'),
    jsonb_build_object('nome', 'The devs list is not readable through the API',
      'ok', not has_table_privilege('authenticated', 'public.devs', 'select') and not has_table_privilege('anon', 'public.devs', 'select'),
      'detalhe', 'Only the Supabase dashboard can change it'),
    jsonb_build_object('nome', 'Signed-out visitors cannot call the dev panel',
      'ok', not has_function_privilege('anon', 'public.dev_resumo()', 'execute')
        and not has_function_privilege('anon', 'public.dev_checagens()', 'execute'),
      'detalhe', 'Signed-in non-devs get error 42501'),
    jsonb_build_object('nome', 'The automatic grade promotion is scheduled',
      'ok', exists (select 1 from cron.job where jobname = 'promover-anos-escolares' and active),
      'detalhe', 'Runs every day at 03:00 (Brasília); the International program changes grade in August')
  );
end;
$$;

revoke execute on function public.dev_checagens() from public, anon;
grant execute on function public.dev_checagens() to authenticated;
