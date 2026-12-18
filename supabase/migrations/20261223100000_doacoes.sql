-- Troca-Livros: fluxo de DOAÇÃO (sem aceitar nem recusar).
--
-- Quem tem um livro com oferta "doacao" ou "ambos" NÃO pode negar o pedido de doação.
-- Por isso não existe convite pendente: ao pedir, quem pede escolhe o exemplar que está vendo
-- (pedir_doacao(exemplar)), o exemplar é RESERVADO na hora (disponivel = false) e a conversa abre
-- direto entre os dois. Dois pedidos para o mesmo exemplar: só o primeiro vence (o outro recebe
-- 'exemplar-indisponivel'). A conversa, a confirmação dos dois, o cancelar e a denúncia são os da troca.
--
-- Reaproveita as tabelas da troca: o pedido ganha um tipo ('troca' | 'doacao'); na doação o pedido já
-- nasce 'atendido', o convite já nasce 'aceito' e a troca não tem exemplar do solicitante.

alter table public.pedidos_troca add column if not exists tipo text not null default 'troca';
alter table public.pedidos_troca drop constraint if exists pedidos_troca_tipo_check;
alter table public.pedidos_troca add constraint pedidos_troca_tipo_check check (tipo in ('troca', 'doacao'));

alter table public.avisos drop constraint avisos_tipo_check;
alter table public.avisos add constraint avisos_tipo_check
  check (tipo in ('livro-alterado-por-dev', 'pedido-de-troca', 'troca-aceita', 'troca-concluida', 'troca-cancelada', 'troca-confirmar',
                  'doacao-pedida', 'doacao-confirmar', 'doacao-concluida', 'doacao-cancelada'));

-- ---------- Pedir uma doação ----------
create or replace function public.pedir_doacao(p_exemplar uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  ex public.exemplares;
  titulo text;
  existente uuid;
  pedido uuid;
  convite uuid;
  troca uuid;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  if not exists (select 1 from public.perfis where id = eu and nome is not null) then
    raise exception 'perfil-incompleto' using errcode = 'P0001';
  end if;

  -- trava o exemplar: dois pedidos ao mesmo tempo, só o primeiro passa
  select * into ex from public.exemplares where id = p_exemplar for update;
  if not found or ex.dono_id = eu or ex.oferta not in ('doacao', 'ambos') then
    raise exception 'exemplar-indisponivel' using errcode = 'P0001';
  end if;

  -- já tenho uma doação em andamento deste livro: devolve a mesma
  select t.id into existente
    from public.trocas t join public.pedidos_troca p on p.id = t.pedido_id
   where t.solicitante_id = eu and p.tipo = 'doacao' and p.isbn13 = ex.isbn13 and t.status = 'combinando'
   limit 1;
  if found then
    return jsonb_build_object('troca_id', existente, 'ja_existia', true);
  end if;

  if not ex.disponivel then raise exception 'exemplar-indisponivel' using errcode = 'P0001'; end if;

  if (select count(*) from public.trocas t join public.pedidos_troca p on p.id = t.pedido_id
       where t.solicitante_id = eu and p.tipo = 'doacao' and t.status = 'combinando') >= 3 then
    raise exception 'limite-de-doacoes' using errcode = 'P0001';
  end if;

  select l.titulo into titulo from public.livros l where l.isbn13 = ex.isbn13;

  insert into public.pedidos_troca (solicitante_id, isbn13, status, tipo) values (eu, ex.isbn13, 'atendido', 'doacao') returning id into pedido;
  insert into public.convites_troca (pedido_id, dono_id, exemplar_id, status, respondido_em)
    values (pedido, ex.dono_id, ex.id, 'aceito', now()) returning id into convite;
  insert into public.trocas (convite_id, pedido_id, solicitante_id, dono_id, exemplar_solicitante_id, exemplar_dono_id)
    values (convite, pedido, eu, ex.dono_id, null, ex.id) returning id into troca;

  update public.exemplares set disponivel = false where id = ex.id;

  insert into public.avisos (user_id, tipo, isbn13, titulo_livro, referencia_id)
    values (ex.dono_id, 'doacao-pedida', ex.isbn13, left(titulo, 300), troca);

  return jsonb_build_object('troca_id', troca, 'ja_existia', false);
end;
$$;

-- ---------- Concluir / desfazer / cancelar: avisos de doação com texto próprio ----------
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
  tp text;
  sou_solicitante boolean;
  ja boolean;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  select * into t from public.trocas where id = p_troca and eu in (solicitante_id, dono_id) for update;
  if not found then raise exception 'troca-nao-encontrada' using errcode = 'P0001'; end if;
  if t.status <> 'combinando' then raise exception 'troca-encerrada' using errcode = 'P0001'; end if;
  sou_solicitante := t.solicitante_id = eu;
  outro := case when sou_solicitante then t.dono_id else t.solicitante_id end;
  ja := case when sou_solicitante then t.solicitante_confirmou_em is not null else t.dono_confirmou_em is not null end;
  select l.titulo, case when p.tipo = 'doacao' then 'doacao' else 'troca' end into titulo, tp
    from public.pedidos_troca p join public.livros l on l.isbn13 = p.isbn13 where p.id = t.pedido_id;

  if not ja then
    if sou_solicitante then
      update public.trocas set solicitante_confirmou_em = now() where id = t.id;
      t.solicitante_confirmou_em := now();
    else
      update public.trocas set dono_confirmou_em = now() where id = t.id;
      t.dono_confirmou_em := now();
    end if;
  end if;

  if t.solicitante_confirmou_em is not null and t.dono_confirmou_em is not null then
    update public.trocas set status = 'concluida', concluida_em = now() where id = t.id;
    delete from public.avisos where referencia_id = t.id and tipo in ('troca-confirmar', 'doacao-confirmar') and lido_em is null;
    insert into public.avisos (user_id, tipo, titulo_livro, referencia_id) values (outro, tp || '-concluida', left(titulo, 300), t.id);
    return jsonb_build_object('status', 'concluida', 'aguardando', false);
  end if;

  if not ja then
    insert into public.avisos (user_id, tipo, titulo_livro, referencia_id) values (outro, tp || '-confirmar', left(titulo, 300), t.id);
  end if;
  return jsonb_build_object('status', 'combinando', 'aguardando', true);
end;
$$;

create or replace function public.desfazer_confirmacao(p_troca uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := (select auth.uid());
  t public.trocas;
  outro uuid;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  select * into t from public.trocas where id = p_troca and eu in (solicitante_id, dono_id) for update;
  if not found then raise exception 'troca-nao-encontrada' using errcode = 'P0001'; end if;
  if t.status <> 'combinando' then raise exception 'troca-encerrada' using errcode = 'P0001'; end if;
  outro := case when t.solicitante_id = eu then t.dono_id else t.solicitante_id end;
  if t.solicitante_id = eu then
    update public.trocas set solicitante_confirmou_em = null where id = t.id;
  else
    update public.trocas set dono_confirmou_em = null where id = t.id;
  end if;
  delete from public.avisos where user_id = outro and referencia_id = t.id and tipo in ('troca-confirmar', 'doacao-confirmar') and lido_em is null;
  return jsonb_build_object('status', 'combinando');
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
  tp text;
begin
  if eu is null then raise exception 'sem-login' using errcode = '42501'; end if;
  select * into t from public.trocas where id = p_troca and eu in (solicitante_id, dono_id) for update;
  if not found then raise exception 'troca-nao-encontrada' using errcode = 'P0001'; end if;
  if t.status <> 'combinando' then raise exception 'troca-encerrada' using errcode = 'P0001'; end if;
  update public.trocas set status = 'cancelada' where id = t.id;
  -- na doação só existe o exemplar do doador (o do solicitante é nulo e é ignorado)
  update public.exemplares set disponivel = true where id in (t.exemplar_solicitante_id, t.exemplar_dono_id);
  outro := case when t.solicitante_id = eu then t.dono_id else t.solicitante_id end;
  select l.titulo, case when p.tipo = 'doacao' then 'doacao' else 'troca' end into titulo, tp
    from public.pedidos_troca p join public.livros l on l.isbn13 = p.isbn13 where p.id = t.pedido_id;
  delete from public.avisos where referencia_id = t.id and tipo in ('troca-confirmar', 'doacao-confirmar') and lido_em is null;
  insert into public.avisos (user_id, tipo, titulo_livro, referencia_id) values (outro, tp || '-cancelada', left(titulo, 300), t.id);
  return jsonb_build_object('status', 'cancelada');
end;
$$;

-- ---------- minhas_trocas: agora diz o tipo (troca | doacao) ----------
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
               'tipo', (select p.tipo from public.pedidos_troca p where p.id = t.pedido_id),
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
                                     where d.troca_id = t.id and d.denunciante_id = eu and d.status = 'aberta'),
               'eu_confirmei', case when t.solicitante_id = eu then t.solicitante_confirmou_em is not null else t.dono_confirmou_em is not null end,
               'outra_confirmou', case when t.solicitante_id = eu then t.dono_confirmou_em is not null else t.solicitante_confirmou_em is not null end) as x
        from public.trocas t
       where eu in (t.solicitante_id, t.dono_id)
       order by t.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;

-- ---------- Painel dos devs: trocas e doações separadas, planilha de contas com números reais ----------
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
    'trocas_em_andamento', (select count(*) from public.trocas t join public.pedidos_troca p on p.id = t.pedido_id where t.status = 'combinando' and p.tipo = 'troca'),
    'trocas_concluidas', (select count(*) from public.trocas t join public.pedidos_troca p on p.id = t.pedido_id where t.status = 'concluida' and p.tipo = 'troca'),
    'trocas_canceladas', (select count(*) from public.trocas t join public.pedidos_troca p on p.id = t.pedido_id where t.status = 'cancelada' and p.tipo = 'troca'),
    'doacoes_em_andamento', (select count(*) from public.trocas t join public.pedidos_troca p on p.id = t.pedido_id where t.status = 'combinando' and p.tipo = 'doacao'),
    'doacoes_concluidas', (select count(*) from public.trocas t join public.pedidos_troca p on p.id = t.pedido_id where t.status = 'concluida' and p.tipo = 'doacao'),
    'doacoes_canceladas', (select count(*) from public.trocas t join public.pedidos_troca p on p.id = t.pedido_id where t.status = 'cancelada' and p.tipo = 'doacao'),
    'pedidos_abertos', (select count(*) from public.pedidos_troca where status = 'aberto'),
    'denuncias_abertas', (select count(*) from public.denuncias_troca where status = 'aberta'),
    'denuncias_total', (select count(*) from public.denuncias_troca));
end;
$$;

create or replace function public.dev_contas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_dev();
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'conta', p.id,
        'nome', nullif(split_part(btrim(p.nome), ' ', 1), ''),
        'grade', p.ano,
        'livros', coalesce(l.n, 0),
        -- trocas concluídas em que a pessoa participou (como quem pediu ou como dono)
        'trocas', (select count(*) from public.trocas t join public.pedidos_troca pt on pt.id = t.pedido_id
                    where t.status = 'concluida' and pt.tipo = 'troca' and p.id in (t.solicitante_id, t.dono_id)),
        -- doações concluídas que a pessoa FEZ (como doadora)
        'doacoes', (select count(*) from public.trocas t join public.pedidos_troca pt on pt.id = t.pedido_id
                     where t.status = 'concluida' and pt.tipo = 'doacao' and t.dono_id = p.id)
      )
      order by lower(nullif(split_part(btrim(p.nome), ' ', 1), '')) nulls last, p.criado_em, p.id
    )
    from public.perfis p
    left join (select e.dono_id, count(*) n from public.exemplares e group by e.dono_id) l on l.dono_id = p.id
    where not public.eh_dev(p.id)
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.pedir_doacao(uuid) from public, anon;
grant execute on function public.pedir_doacao(uuid) to authenticated;
