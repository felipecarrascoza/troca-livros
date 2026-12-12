-- Troca-Livros: nomes dos anos em inglês (Internacional) e promoção automática de ano escolar.
-- Para voltar aos nomes em português e entender a lógica, veja docs/ANO-ESCOLAR-AUTOMATICO.md.
--
-- Como funciona:
--  * Cada aluno guarda o ano escolar (ex.: "Tenth grade") e o "ano letivo" em que isso valia
--    (ano_letivo = ano em que o ano letivo COMEÇOU; ex.: 2026 vale de ago/2026 a jul/2027).
--  * public.calendario_programas diz em que mês começa o ano letivo de cada programa
--    (Internacional: agosto = 8; quando o Brasileiro voltar: fevereiro = 2).
--  * Todo dia, um agendamento (pg_cron) chama public.promover_anos(): quem ficou para trás
--    sobe de ano. Passou de "Twelfth grade", vira "Graduated" (formado).
--  * A data é a do SERVIDOR, não a do navegador de quem está no site.

-- ---------- 1) Novos nomes dos anos ----------
alter table public.perfis drop constraint perfis_ano_check;

update public.perfis set ano = case ano
  when '6º ano (Fundamental)' then 'Sixth grade'
  when '7º ano (Fundamental)' then 'Seventh grade'
  when '8º ano (Fundamental)' then 'Eighth grade'
  when '9º ano (Fundamental)' then 'Ninth grade'
  when '1º ano (Ensino Médio)' then 'Tenth grade'
  when '2º ano (Ensino Médio)' then 'Eleventh grade'
  when '3º ano (Ensino Médio)' then 'Twelfth grade'
  else ano end
where ano is not null;

alter table public.perfis add constraint perfis_ano_check check (ano in (
  'Sixth grade', 'Seventh grade', 'Eighth grade', 'Ninth grade',
  'Tenth grade', 'Eleventh grade', 'Twelfth grade', 'Graduated'));

-- ---------- 2) Em que ano letivo o "ano" foi informado ----------
alter table public.perfis add column ano_letivo smallint;

create table public.calendario_programas (
  programa text primary key,
  mes_inicio smallint not null check (mes_inicio between 1 and 12)
);
alter table public.calendario_programas enable row level security;
-- sem políticas de propósito: só o servidor lê (as funções abaixo)
revoke all on public.calendario_programas from anon, authenticated;

insert into public.calendario_programas (programa, mes_inicio) values ('Internacional', 8);
-- Quando o Brasileiro voltar: insert into public.calendario_programas values ('Brasileiro', 2);

-- Ano letivo que está valendo numa data: começa no mês indicado (agosto = 8).
-- Em janeiro/2027 o Internacional ainda está no ano letivo 2026.
create or replace function public.ano_letivo_atual(prog text, hoje date default current_date)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select (case when extract(month from hoje) >= c.mes_inicio
               then extract(year from hoje)::int
               else extract(year from hoje)::int - 1 end)::smallint
  from public.calendario_programas c
  where c.programa = coalesce(prog, 'Internacional');
$$;

-- Quem já tem ano informado agora: vale o ano letivo de hoje
update public.perfis set ano_letivo = public.ano_letivo_atual(programa) where ano is not null;

-- Quando a pessoa escolhe o ano (cadastro ou troca), o servidor anota o ano letivo atual.
-- (Se quem está mudando é a promoção automática, ela já define o ano_letivo e o gatilho não mexe.)
create or replace function public.definir_ano_letivo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.ano is not null
     and (tg_op = 'INSERT'
          or (new.ano is distinct from old.ano and new.ano_letivo is not distinct from old.ano_letivo)) then
    new.ano_letivo := public.ano_letivo_atual(new.programa);
  end if;
  return new;
end;
$$;

create trigger perfis_definir_ano_letivo
  before insert or update of ano on public.perfis
  for each row execute function public.definir_ano_letivo();

-- ---------- 3) Promoção automática ----------
-- Sobe de ano quem ficou para trás (pode subir mais de um, se ninguém rodou por muito tempo).
-- "hoje" existe só para testar com datas de mentira. Devolve quantas pessoas mudaram de ano.
create or replace function public.promover_anos(hoje date default current_date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  anos text[] := array['Sixth grade','Seventh grade','Eighth grade','Ninth grade',
                       'Tenth grade','Eleventh grade','Twelfth grade','Graduated'];
  mudaram integer;
begin
  update public.perfis p
  set ano = anos[least(array_position(anos, p.ano) + (a.atual - p.ano_letivo), array_length(anos, 1))],
      ano_letivo = a.atual
  from (select id, public.ano_letivo_atual(programa, hoje) as atual from public.perfis) a
  where a.id = p.id
    and p.ano is not null and p.ano <> 'Graduated'
    and p.ano_letivo is not null and a.atual is not null
    and p.ano_letivo < a.atual;
  get diagnostics mudaram = row_count;
  return mudaram;
end;
$$;

-- Ninguém chama estas funções pela API (o agendamento roda como dono do banco)
revoke execute on function public.ano_letivo_atual(text, date) from public, anon, authenticated;
revoke execute on function public.definir_ano_letivo() from public, anon, authenticated;
revoke execute on function public.promover_anos(date) from public, anon, authenticated;

-- ---------- 4) Agendamento (todo dia, 06:00 UTC = 03:00 em Brasília) ----------
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule('promover-anos-escolares', '0 6 * * *', $cron$select public.promover_anos();$cron$);

-- ---------- 5) Painel dos devs: anos em ordem + checagem do agendamento ----------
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
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', case when n < 5 then null else n end, 'poucos', n < 5) order by array_position(array['Sixth grade','Seventh grade','Eighth grade','Ninth grade','Tenth grade','Eleventh grade','Twelfth grade','Graduated'], g)), '[]'::jsonb)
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
      'detalhe', 'E quem está logado sem ser dev leva erro 42501'),
    jsonb_build_object('nome', 'Promoção automática de ano escolar está agendada',
      'ok', exists (select 1 from cron.job where jobname = 'promover-anos-escolares' and active),
      'detalhe', 'Roda todo dia às 03h (Brasília); o Internacional muda de ano em agosto')
  );
end;
$$;


revoke execute on function public.dev_resumo() from public, anon;
revoke execute on function public.dev_checagens() from public, anon;
grant execute on function public.dev_resumo() to authenticated;
grant execute on function public.dev_checagens() to authenticated;

-- ---------------------------------------------------------------------------
-- COMO ERA ANTES (nomes dos anos em português), se um dia precisar:
--   alter table public.perfis drop constraint perfis_ano_check;
--   update public.perfis set ano = case ano
--     when 'Sixth grade' then '6º ano (Fundamental)'   when 'Seventh grade' then '7º ano (Fundamental)'
--     when 'Eighth grade' then '8º ano (Fundamental)'  when 'Ninth grade' then '9º ano (Fundamental)'
--     when 'Tenth grade' then '1º ano (Ensino Médio)'  when 'Eleventh grade' then '2º ano (Ensino Médio)'
--     when 'Twelfth grade' then '3º ano (Ensino Médio)' else ano end where ano is not null;
--   alter table public.perfis add constraint perfis_ano_check check (ano in (
--     '6º ano (Fundamental)','7º ano (Fundamental)','8º ano (Fundamental)','9º ano (Fundamental)',
--     '1º ano (Ensino Médio)','2º ano (Ensino Médio)','3º ano (Ensino Médio)'));
--   (quem já virou "Graduated" precisa ser tratado à mão antes)
-- ---------------------------------------------------------------------------
