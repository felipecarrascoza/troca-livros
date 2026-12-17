-- Troca-Livros: esquema de troca (fase 1, só o banco).
--
-- Fluxo: uma pessoa (solicitante) pede um livro. Todos os donos disponíveis desse livro recebem
-- um convite e podem ver os livros que o solicitante oferece. Quem aceitar escolhe um deles; o
-- pedido fecha para os demais e abre um chat só entre os dois.
--
--  * pedidos_troca    o pedido (um por pessoa e livro enquanto estiver aberto)
--  * ofertas_pedido   os exemplares que o solicitante oferece naquele pedido
--  * convites_troca   um convite por dono do livro pedido
--  * trocas           a troca combinada (depois do aceite)
--  * mensagens        o chat da troca
--
-- SEGURANÇA: nenhuma dessas tabelas tem policy, então o site (anon/authenticated) NÃO lê nem grava
-- nelas diretamente. Tudo passa pelas funções abaixo (security definer), que conferem quem está
-- chamando e só devolvem o necessário (primeiro nome, nunca e-mail).

-- ---------- Avisos: novos tipos ----------
alter table public.avisos drop constraint avisos_tipo_check;
alter table public.avisos add constraint avisos_tipo_check
  check (tipo in ('livro-alterado-por-dev', 'pedido-de-troca', 'troca-aceita', 'troca-concluida', 'troca-cancelada'));
alter table public.avisos add column referencia_id uuid;

-- ---------- Tabelas ----------
create table public.pedidos_troca (
  id uuid primary key default gen_random_uuid(),
  solicitante_id uuid not null references public.perfis (id) on delete cascade,
  isbn13 text not null references public.livros (isbn13),
  status text not null default 'aberto' check (status in ('aberto', 'atendido', 'cancelado')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index pedidos_troca_um_aberto on public.pedidos_troca (solicitante_id, isbn13) where status = 'aberto';
create index pedidos_troca_solicitante_idx on public.pedidos_troca (solicitante_id, criado_em desc);
create index pedidos_troca_isbn_idx on public.pedidos_troca (isbn13);

create table public.ofertas_pedido (
  pedido_id uuid not null references public.pedidos_troca (id) on delete cascade,
  exemplar_id uuid not null references public.exemplares (id) on delete cascade,
  primary key (pedido_id, exemplar_id)
);
create index ofertas_pedido_exemplar_idx on public.ofertas_pedido (exemplar_id);

create table public.convites_troca (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos_troca (id) on delete cascade,
  dono_id uuid not null references public.perfis (id) on delete cascade,
  exemplar_id uuid not null references public.exemplares (id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'aceito', 'recusado', 'encerrado')),
  exemplar_escolhido_id uuid references public.exemplares (id) on delete set null,
  criado_em timestamptz not null default now(),
  respondido_em timestamptz,
  unique (pedido_id, dono_id)
);
create index convites_troca_dono_idx on public.convites_troca (dono_id, status, criado_em desc);
create index convites_troca_exemplar_idx on public.convites_troca (exemplar_id);
create index convites_troca_escolhido_idx on public.convites_troca (exemplar_escolhido_id);

create table public.trocas (
  id uuid primary key default gen_random_uuid(),
  convite_id uuid not null unique references public.convites_troca (id) on delete cascade,
  pedido_id uuid not null references public.pedidos_troca (id) on delete cascade,
  solicitante_id uuid not null references public.perfis (id) on delete cascade,
  dono_id uuid not null references public.perfis (id) on delete cascade,
  exemplar_solicitante_id uuid references public.exemplares (id) on delete set null,
  exemplar_dono_id uuid references public.exemplares (id) on delete set null,
  status text not null default 'combinando' check (status in ('combinando', 'concluida', 'cancelada')),
  criado_em timestamptz not null default now(),
  concluida_em timestamptz,
  check (solicitante_id <> dono_id)
);
create index trocas_solicitante_idx on public.trocas (solicitante_id, criado_em desc);
create index trocas_dono_idx on public.trocas (dono_id, criado_em desc);
create index trocas_pedido_idx on public.trocas (pedido_id);
create index trocas_ex_sol_idx on public.trocas (exemplar_solicitante_id);
create index trocas_ex_dono_idx on public.trocas (exemplar_dono_id);

create table public.mensagens (
  id uuid primary key default gen_random_uuid(),
  troca_id uuid not null references public.trocas (id) on delete cascade,
  autor_id uuid not null references public.perfis (id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 500),
  criado_em timestamptz not null default now()
);
create index mensagens_troca_idx on public.mensagens (troca_id, criado_em);
create index mensagens_autor_idx on public.mensagens (autor_id);

-- RLS ligada e SEM policy de propósito: só as funções abaixo mexem nessas tabelas.
alter table public.pedidos_troca enable row level security;
alter table public.ofertas_pedido enable row level security;
alter table public.convites_troca enable row level security;
alter table public.trocas enable row level security;
alter table public.mensagens enable row level security;
revoke all on public.pedidos_troca, public.ofertas_pedido, public.convites_troca, public.trocas, public.mensagens from anon, authenticated;

comment on table public.pedidos_troca is 'Pedidos de troca. Sem policy de propósito: o acesso é só pelas funções pedir_troca, meus_pedidos etc.';
comment on table public.convites_troca is 'Um convite por dono do livro pedido. Sem policy de propósito.';
comment on table public.trocas is 'Troca combinada entre duas pessoas. Sem policy de propósito.';
comment on table public.mensagens is 'Chat da troca (texto simples, até 500 caracteres). Sem policy de propósito.';

-- ---------- Se um exemplar deixa de estar disponível, os convites pendentes dele se encerram ----------
create or replace function public.encerrar_convites_do_exemplar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.disponivel = false and old.disponivel = true then
    update public.convites_troca set status = 'encerrado', respondido_em = now()
     where exemplar_id = new.id and status = 'pendente';
  end if;
  return new;
end;
$$;
revoke execute on function public.encerrar_convites_do_exemplar() from public, anon, authenticated;
create trigger exemplares_encerram_convites
  after update of disponivel on public.exemplares
  for each row execute function public.encerrar_convites_do_exemplar();

-- ---------- Ajuda: primeiro nome ----------
create or replace function public.primeiro_nome(p_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(btrim(coalesce(nome, '')), ' ', 1) from public.perfis where id = p_id;
$$;
revoke execute on function public.primeiro_nome(uuid) from public, anon, authenticated;

-- ---------- Quantas pessoas (além de mim) têm o livro para troca ----------
create or replace function public.donos_do_livro(p_isbn text)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  return (select count(distinct e.dono_id)::int from public.exemplares e
           where e.isbn13 = p_isbn and e.disponivel and e.oferta in ('troca', 'ambos') and e.dono_id <> eu);
end;
$$;

-- ---------- Pedir uma troca ----------
-- p_oferecidos: exemplares MEUS (disponíveis, para troca) que eu aceito dar em troca.
create or replace function public.pedir_troca(p_isbn text, p_oferecidos uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  titulo text;
  ofer uuid[];
  pedido uuid;
  existente uuid;
  n_convites integer;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  if not exists (select 1 from public.perfis where id = eu and nome is not null) then
    raise exception 'perfil-incompleto' using errcode = 'P0001';
  end if;

  select l.titulo into titulo from public.livros l where l.isbn13 = p_isbn;
  if not found then raise exception 'livro-nao-encontrado' using errcode = 'P0001'; end if;

  select id into existente from public.pedidos_troca where solicitante_id = eu and isbn13 = p_isbn and status = 'aberto';
  if found then
    return jsonb_build_object('pedido_id', existente, 'ja_existia', true);
  end if;

  select coalesce(array_agg(distinct x), '{}') into ofer from unnest(coalesce(p_oferecidos, '{}')) x;
  if cardinality(ofer) < 1 or cardinality(ofer) > 10 then raise exception 'oferta-invalida' using errcode = 'P0001'; end if;
  if (select count(*) from public.exemplares e
       where e.id = any (ofer) and e.dono_id = eu and e.disponivel and e.oferta in ('troca', 'ambos')) <> cardinality(ofer) then
    raise exception 'oferta-invalida' using errcode = 'P0001';
  end if;

  if (select count(*) from public.pedidos_troca where solicitante_id = eu and status = 'aberto') >= 5 then
    raise exception 'limite-de-pedidos' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.exemplares e
                  where e.isbn13 = p_isbn and e.disponivel and e.oferta in ('troca', 'ambos') and e.dono_id <> eu) then
    raise exception 'sem-donos' using errcode = 'P0001';
  end if;

  insert into public.pedidos_troca (solicitante_id, isbn13) values (eu, p_isbn) returning id into pedido;
  insert into public.ofertas_pedido (pedido_id, exemplar_id) select pedido, x from unnest(ofer) x;

  -- um convite por dono (o exemplar mais antigo dele), nunca para mim
  with donos as (
    select distinct on (e.dono_id) e.dono_id, e.id as exemplar_id
      from public.exemplares e
     where e.isbn13 = p_isbn and e.disponivel and e.oferta in ('troca', 'ambos') and e.dono_id <> eu
     order by e.dono_id, e.criado_em, e.id),
  novos as (
    insert into public.convites_troca (pedido_id, dono_id, exemplar_id)
    select pedido, d.dono_id, d.exemplar_id from donos d
    returning id, dono_id)
  insert into public.avisos (user_id, tipo, isbn13, titulo_livro, referencia_id)
  select n.dono_id, 'pedido-de-troca', p_isbn, left(titulo, 300), n.id from novos n;

  select count(*) into n_convites from public.convites_troca where pedido_id = pedido;
  return jsonb_build_object('pedido_id', pedido, 'convites', n_convites, 'ja_existia', false);
end;
$$;

-- ---------- Responder a um convite (aceitar escolhendo um livro, ou recusar) ----------
create or replace function public.responder_convite(p_convite uuid, p_aceitar boolean, p_exemplar_escolhido uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  conv public.convites_troca;
  ped public.pedidos_troca;
  troca uuid;
  titulo text;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;

  select * into conv from public.convites_troca where id = p_convite and dono_id = eu;
  if not found then raise exception 'convite-nao-encontrado' using errcode = 'P0001'; end if;
  -- bloqueia primeiro o PEDIDO (sempre nesta ordem, para duas pessoas aceitando ao mesmo tempo não travarem uma à outra)
  select * into ped from public.pedidos_troca where id = conv.pedido_id for update;
  -- depois do bloqueio, relê e bloqueia o convite (outra pessoa pode ter aceitado enquanto esperávamos)
  select * into conv from public.convites_troca where id = p_convite for update;

  if conv.status <> 'pendente' then
    raise exception 'convite-ja-respondido' using errcode = 'P0001';
  end if;
  if ped.status <> 'aberto' then
    update public.convites_troca set status = 'encerrado', respondido_em = now() where id = conv.id;
    raise exception 'pedido-encerrado' using errcode = 'P0001';
  end if;

  if not coalesce(p_aceitar, false) then
    update public.convites_troca set status = 'recusado', respondido_em = now() where id = conv.id;
    return jsonb_build_object('status', 'recusado');
  end if;

  -- aceitar: o meu exemplar ainda precisa estar disponível, e o escolhido precisa ser do solicitante,
  -- ter sido oferecido neste pedido e continuar disponível
  if p_exemplar_escolhido is null
     or not exists (select 1 from public.exemplares e where e.id = conv.exemplar_id and e.dono_id = eu and e.disponivel)
     or not exists (select 1 from public.ofertas_pedido o
                      join public.exemplares e on e.id = o.exemplar_id
                     where o.pedido_id = ped.id and o.exemplar_id = p_exemplar_escolhido
                       and e.dono_id = ped.solicitante_id and e.disponivel) then
    raise exception 'oferta-indisponivel' using errcode = 'P0001';
  end if;

  update public.pedidos_troca set status = 'atendido', atualizado_em = now() where id = ped.id;
  update public.convites_troca set status = 'aceito', exemplar_escolhido_id = p_exemplar_escolhido, respondido_em = now() where id = conv.id;
  update public.convites_troca set status = 'encerrado', respondido_em = now()
   where pedido_id = ped.id and id <> conv.id and status = 'pendente';

  insert into public.trocas (convite_id, pedido_id, solicitante_id, dono_id, exemplar_solicitante_id, exemplar_dono_id)
  values (conv.id, ped.id, ped.solicitante_id, eu, p_exemplar_escolhido, conv.exemplar_id)
  returning id into troca;

  -- os dois exemplares saem das ofertas (o gatilho encerra os outros convites que dependiam deles)
  update public.exemplares set disponivel = false where id in (p_exemplar_escolhido, conv.exemplar_id);

  select l.titulo into titulo from public.livros l where l.isbn13 = ped.isbn13;
  insert into public.avisos (user_id, tipo, isbn13, titulo_livro, referencia_id)
  values (ped.solicitante_id, 'troca-aceita', ped.isbn13, left(titulo, 300), troca);

  return jsonb_build_object('status', 'aceito', 'troca_id', troca);
end;
$$;

-- ---------- Cancelar o meu pedido ----------
create or replace function public.cancelar_pedido(p_pedido uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  ped public.pedidos_troca;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  select * into ped from public.pedidos_troca where id = p_pedido and solicitante_id = eu for update;
  if not found then raise exception 'pedido-nao-encontrado' using errcode = 'P0001'; end if;
  if ped.status <> 'aberto' then raise exception 'pedido-encerrado' using errcode = 'P0001'; end if;
  update public.pedidos_troca set status = 'cancelado', atualizado_em = now() where id = ped.id;
  update public.convites_troca set status = 'encerrado', respondido_em = now() where pedido_id = ped.id and status = 'pendente';
  return jsonb_build_object('status', 'cancelado');
end;
$$;

-- ---------- Chat ----------
create or replace function public.enviar_mensagem(p_troca uuid, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  t public.trocas;
  txt text := btrim(coalesce(p_texto, ''));
  nova uuid;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  select * into t from public.trocas where id = p_troca and eu in (solicitante_id, dono_id);
  if not found then raise exception 'troca-nao-encontrada' using errcode = 'P0001'; end if;
  if t.status <> 'combinando' then raise exception 'troca-encerrada' using errcode = 'P0001'; end if;
  if char_length(txt) < 1 or char_length(txt) > 500 then raise exception 'texto-invalido' using errcode = 'P0001'; end if;
  -- freio simples contra spam: no máximo 30 mensagens por minuto por pessoa
  if (select count(*) from public.mensagens where autor_id = eu and criado_em > now() - interval '1 minute') >= 30 then
    raise exception 'muitas-mensagens' using errcode = 'P0001';
  end if;
  insert into public.mensagens (troca_id, autor_id, texto) values (t.id, eu, txt) returning id into nova;
  return jsonb_build_object('id', nova);
end;
$$;

create or replace function public.mensagens_da_troca(p_troca uuid, p_depois timestamptz default null)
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
  if not exists (select 1 from public.trocas t where t.id = p_troca and eu in (t.solicitante_id, t.dono_id)) then
    raise exception 'troca-nao-encontrada' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'texto', m.texto, 'criado_em', m.criado_em,
                                        'minha', m.autor_id = eu, 'autor', public.primeiro_nome(m.autor_id))
                     order by m.criado_em, m.id)
      from (select * from public.mensagens
             where troca_id = p_troca and (p_depois is null or criado_em > p_depois)
             order by criado_em desc, id limit 200) m), '[]'::jsonb);
end;
$$;

-- ---------- Concluir / cancelar uma troca combinada ----------
create or replace function public.concluir_troca(p_troca uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  t public.trocas;
  outro uuid;
  titulo text;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  select * into t from public.trocas where id = p_troca and eu in (solicitante_id, dono_id) for update;
  if not found then raise exception 'troca-nao-encontrada' using errcode = 'P0001'; end if;
  if t.status <> 'combinando' then raise exception 'troca-encerrada' using errcode = 'P0001'; end if;
  update public.trocas set status = 'concluida', concluida_em = now() where id = t.id;
  outro := case when t.solicitante_id = eu then t.dono_id else t.solicitante_id end;
  select l.titulo into titulo from public.pedidos_troca p join public.livros l on l.isbn13 = p.isbn13 where p.id = t.pedido_id;
  insert into public.avisos (user_id, tipo, titulo_livro, referencia_id) values (outro, 'troca-concluida', left(titulo, 300), t.id);
  return jsonb_build_object('status', 'concluida');
end;
$$;

create or replace function public.cancelar_troca(p_troca uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  t public.trocas;
  outro uuid;
  titulo text;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  select * into t from public.trocas where id = p_troca and eu in (solicitante_id, dono_id) for update;
  if not found then raise exception 'troca-nao-encontrada' using errcode = 'P0001'; end if;
  if t.status <> 'combinando' then raise exception 'troca-encerrada' using errcode = 'P0001'; end if;
  update public.trocas set status = 'cancelada' where id = t.id;
  -- os dois exemplares voltam a ficar disponíveis
  update public.exemplares set disponivel = true where id in (t.exemplar_solicitante_id, t.exemplar_dono_id);
  outro := case when t.solicitante_id = eu then t.dono_id else t.solicitante_id end;
  select l.titulo into titulo from public.pedidos_troca p join public.livros l on l.isbn13 = p.isbn13 where p.id = t.pedido_id;
  insert into public.avisos (user_id, tipo, titulo_livro, referencia_id) values (outro, 'troca-cancelada', left(titulo, 300), t.id);
  return jsonb_build_object('status', 'cancelada');
end;
$$;

-- ---------- Leituras para as telas (só o necessário; primeiro nome, nunca e-mail) ----------
-- Convites que EU recebi: o livro pedido, quem pediu e os livros que a pessoa oferece (só os ainda disponíveis).
create or replace function public.meus_convites()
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
      select c.criado_em as criado,
             jsonb_build_object(
               'id', c.id, 'status', c.status, 'criado_em', c.criado_em, 'pedido_id', p.id,
               'solicitante', public.primeiro_nome(p.solicitante_id),
               'livro', jsonb_build_object('isbn13', l.isbn13, 'titulo', l.titulo, 'autores', l.autores, 'capa_url', l.capa_url),
               'meu_exemplar_id', c.exemplar_id,
               'troca_id', (select t.id from public.trocas t where t.convite_id = c.id),
               'oferecidos', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'exemplar_id', e.id, 'isbn13', ol.isbn13, 'titulo', ol.titulo, 'autores', ol.autores,
                           'paginas', ol.paginas, 'capa_url', ol.capa_url, 'generos', ol.generos,
                           'estado', e.estado, 'observacao', e.observacao) order by e.criado_em)
                    from public.ofertas_pedido o
                    join public.exemplares e on e.id = o.exemplar_id
                    join public.livros ol on ol.isbn13 = e.isbn13
                   where o.pedido_id = p.id and e.disponivel and e.dono_id = p.solicitante_id), '[]'::jsonb)) as x
        from public.convites_troca c
        join public.pedidos_troca p on p.id = c.pedido_id
        join public.livros l on l.isbn13 = p.isbn13
       where c.dono_id = eu
       order by c.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;

-- Pedidos que EU fiz, com o andamento dos convites.
create or replace function public.meus_pedidos()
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
      select p.criado_em as criado,
             jsonb_build_object(
               'id', p.id, 'status', p.status, 'criado_em', p.criado_em,
               'livro', jsonb_build_object('isbn13', l.isbn13, 'titulo', l.titulo, 'autores', l.autores, 'capa_url', l.capa_url),
               'convites', (select count(*) from public.convites_troca c where c.pedido_id = p.id),
               'pendentes', (select count(*) from public.convites_troca c where c.pedido_id = p.id and c.status = 'pendente'),
               'recusados', (select count(*) from public.convites_troca c where c.pedido_id = p.id and c.status = 'recusado'),
               'troca_id', (select t.id from public.trocas t where t.pedido_id = p.id)) as x
        from public.pedidos_troca p
        join public.livros l on l.isbn13 = p.isbn13
       where p.solicitante_id = eu
       order by p.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;

-- Trocas combinadas em que EU estou (as duas pontas).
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
               'ultima_mensagem_em', (select max(m.criado_em) from public.mensagens m where m.troca_id = t.id)) as x
        from public.trocas t
       where eu in (t.solicitante_id, t.dono_id)
       order by t.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;

-- ---------- Quem pode chamar: só quem fez login ----------
do $$
declare f text;
begin
  foreach f in array array[
    'donos_do_livro(text)', 'pedir_troca(text, uuid[])', 'responder_convite(uuid, boolean, uuid)', 'cancelar_pedido(uuid)',
    'enviar_mensagem(uuid, text)', 'mensagens_da_troca(uuid, timestamptz)', 'concluir_troca(uuid)', 'cancelar_troca(uuid)',
    'meus_convites()', 'meus_pedidos()', 'minhas_trocas()'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
