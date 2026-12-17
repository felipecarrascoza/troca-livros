-- Troca-Livros: denúncia de conversa de troca (fase 4).
-- Quem faz parte de uma troca pode denunciar a conversa. Só os devs leem as conversas DENUNCIADAS,
-- e cada leitura fica registrada. Como nas outras tabelas de troca: RLS ligado, SEM policy e sem
-- privilégio para anon/authenticated; tudo passa por funções SECURITY DEFINER.

create table if not exists public.denuncias_troca (
  id uuid primary key default gen_random_uuid(),
  troca_id uuid not null references public.trocas (id) on delete cascade,
  denunciante_id uuid not null references auth.users (id) on delete cascade,
  motivo text not null check (motivo in ('rude', 'pessoal', 'spam', 'outro')),
  detalhe text check (detalhe is null or char_length(detalhe) <= 300),
  status text not null default 'aberta' check (status in ('aberta', 'resolvida')),
  nota_dev text check (nota_dev is null or char_length(nota_dev) <= 300),
  resolvida_por uuid references auth.users (id) on delete set null,
  resolvida_em timestamptz,
  criado_em timestamptz not null default now()
);
create unique index if not exists denuncias_troca_uma_aberta on public.denuncias_troca (troca_id, denunciante_id) where status = 'aberta';
create index if not exists denuncias_troca_status on public.denuncias_troca (status, criado_em desc);
create index if not exists denuncias_troca_troca on public.denuncias_troca (troca_id);
create index if not exists denuncias_troca_denunciante on public.denuncias_troca (denunciante_id, criado_em desc);
create index if not exists denuncias_troca_resolvida_por on public.denuncias_troca (resolvida_por);

create table if not exists public.denuncias_leituras (
  id uuid primary key default gen_random_uuid(),
  denuncia_id uuid not null references public.denuncias_troca (id) on delete cascade,
  dev_id uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists denuncias_leituras_denuncia on public.denuncias_leituras (denuncia_id);
create index if not exists denuncias_leituras_dev on public.denuncias_leituras (dev_id);

alter table public.denuncias_troca enable row level security;
alter table public.denuncias_leituras enable row level security;
revoke all on public.denuncias_troca from anon, authenticated;
revoke all on public.denuncias_leituras from anon, authenticated;

comment on table public.denuncias_troca is 'Denúncias de conversas de troca. Só por funções (denunciar_troca, dev_*). RLS sem policy de propósito.';
comment on table public.denuncias_leituras is 'Registro de cada vez que um dev leu uma conversa denunciada. Só por funções.';

-- ---------- Denunciar (quem faz parte da troca) ----------
create or replace function public.denunciar_troca(p_troca uuid, p_motivo text, p_detalhe text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  detalhe text := nullif(btrim(coalesce(p_detalhe, '')), '');
  existente uuid;
  nova uuid;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  if not exists (select 1 from public.trocas t where t.id = p_troca and eu in (t.solicitante_id, t.dono_id)) then
    raise exception 'troca-nao-encontrada' using errcode = 'P0001';
  end if;
  if p_motivo is null or p_motivo not in ('rude', 'pessoal', 'spam', 'outro') then
    raise exception 'motivo-invalido' using errcode = 'P0001';
  end if;
  if detalhe is not null and char_length(detalhe) > 300 then
    raise exception 'texto-invalido' using errcode = 'P0001';
  end if;
  select d.id into existente from public.denuncias_troca d
   where d.troca_id = p_troca and d.denunciante_id = eu and d.status = 'aberta';
  if existente is not null then
    return jsonb_build_object('id', existente, 'ja_existia', true);
  end if;
  -- freio simples contra abuso: no máximo 5 denúncias por pessoa por dia
  if (select count(*) from public.denuncias_troca d where d.denunciante_id = eu and d.criado_em > now() - interval '1 day') >= 5 then
    raise exception 'muitas-denuncias' using errcode = 'P0001';
  end if;
  insert into public.denuncias_troca (troca_id, denunciante_id, motivo, detalhe)
  values (p_troca, eu, p_motivo, detalhe) returning id into nova;
  return jsonb_build_object('id', nova, 'ja_existia', false);
end;
$$;

-- ---------- minhas_trocas: agora diz se EU já denunciei ----------
create or replace function public.minhas_trocas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(x order by s.criado desc) from (
      select t.criado_em as criado,
             jsonb_build_object(
               'id', t.id, 'status', t.status, 'criado_em', t.criado_em,
               'outra_pessoa', public.primeiro_nome(case when t.solicitante_id = eu then t.dono_id else t.solicitante_id end),
               'eu_pedi', t.solicitante_id = eu,
               'livro_que_eu_dou', (select jsonb_build_object('titulo', l.titulo, 'capa_url', l.capa_url)
                                      from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
                                     where e.id = case when t.solicitante_id = eu then t.exemplar_solicitante_id else t.exemplar_dono_id end),
               'livro_que_eu_recebo', (select jsonb_build_object('titulo', l.titulo, 'capa_url', l.capa_url)
                                         from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
                                        where e.id = case when t.solicitante_id = eu then t.exemplar_dono_id else t.exemplar_solicitante_id end),
               'ultima_mensagem_em', (select max(m.criado_em) from public.mensagens m where m.troca_id = t.id),
               'denunciei', exists (select 1 from public.denuncias_troca d
                                     where d.troca_id = t.id and d.denunciante_id = eu and d.status = 'aberta')) as x
        from public.trocas t
       where eu in (t.solicitante_id, t.dono_id)
       order by t.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;

-- ---------- Só devs ----------
create or replace function public.dev_resumo_trocas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_dev();
  return jsonb_build_object(
    'trocas_em_andamento', (select count(*) from public.trocas where status = 'combinando'),
    'trocas_concluidas', (select count(*) from public.trocas where status = 'concluida'),
    'trocas_canceladas', (select count(*) from public.trocas where status = 'cancelada'),
    'pedidos_abertos', (select count(*) from public.pedidos_troca where status = 'aberto'),
    'denuncias_abertas', (select count(*) from public.denuncias_troca where status = 'aberta'),
    'denuncias_total', (select count(*) from public.denuncias_troca));
end;
$$;

create or replace function public.dev_denuncias()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_dev();
  return coalesce((
    select jsonb_agg(x order by s.ordem, s.criado desc) from (
      select (d.status = 'aberta') as ordem_aberta, case when d.status = 'aberta' then 0 else 1 end as ordem, d.criado_em as criado,
             jsonb_build_object(
               'id', d.id, 'criado_em', d.criado_em, 'status', d.status, 'motivo', d.motivo,
               'detalhe', d.detalhe, 'nota_dev', d.nota_dev, 'resolvida_em', d.resolvida_em,
               'denunciante', public.primeiro_nome(d.denunciante_id),
               'denunciado', public.primeiro_nome(case when t.solicitante_id = d.denunciante_id then t.dono_id else t.solicitante_id end),
               'troca_status', t.status,
               'mensagens', (select count(*) from public.mensagens m where m.troca_id = t.id)) as x
        from public.denuncias_troca d join public.trocas t on t.id = d.troca_id
       order by case when d.status = 'aberta' then 0 else 1 end, d.criado_em desc
       limit 100) s), '[]'::jsonb);
end;
$$;

create or replace function public.dev_conversa_denunciada(p_denuncia uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  dn public.denuncias_troca;
  t public.trocas;
begin
  perform public.exigir_dev();
  select * into dn from public.denuncias_troca where id = p_denuncia;
  if not found then raise exception 'denuncia-nao-encontrada' using errcode = 'P0001'; end if;
  select * into t from public.trocas where id = dn.troca_id;
  -- cada leitura de uma conversa denunciada fica registrada
  insert into public.denuncias_leituras (denuncia_id, dev_id) values (dn.id, (select auth.uid()));
  return jsonb_build_object(
    'denuncia', jsonb_build_object('id', dn.id, 'motivo', dn.motivo, 'detalhe', dn.detalhe, 'status', dn.status,
                                   'nota_dev', dn.nota_dev, 'criado_em', dn.criado_em),
    'denunciante', public.primeiro_nome(dn.denunciante_id),
    'denunciado', public.primeiro_nome(case when t.solicitante_id = dn.denunciante_id then t.dono_id else t.solicitante_id end),
    'troca_status', t.status,
    'mensagens', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'texto', m.texto, 'criado_em', m.criado_em,
                                          'autor', public.primeiro_nome(m.autor_id), 'denunciante', m.autor_id = dn.denunciante_id)
                       order by m.criado_em, m.id)
        from (select * from public.mensagens where troca_id = t.id order by criado_em desc, id limit 200) m), '[]'::jsonb));
end;
$$;

create or replace function public.dev_resolver_denuncia(p_denuncia uuid, p_nota text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  nota text := nullif(btrim(coalesce(p_nota, '')), '');
  feito uuid;
begin
  perform public.exigir_dev();
  if nota is not null and char_length(nota) > 300 then raise exception 'texto-invalido' using errcode = 'P0001'; end if;
  update public.denuncias_troca
     set status = 'resolvida', nota_dev = nota, resolvida_por = (select auth.uid()), resolvida_em = now()
   where id = p_denuncia and status = 'aberta'
   returning id into feito;
  if feito is null then raise exception 'denuncia-nao-encontrada' using errcode = 'P0001'; end if;
  return jsonb_build_object('status', 'resolvida');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'denunciar_troca(uuid, text, text)', 'minhas_trocas()', 'dev_resumo_trocas()', 'dev_denuncias()',
    'dev_conversa_denunciada(uuid)', 'dev_resolver_denuncia(uuid, text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
