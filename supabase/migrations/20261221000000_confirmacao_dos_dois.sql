-- Troca-Livros: a troca só é concluída quando os DOIS confirmam.
-- Antes, qualquer um dos lados concluía sozinho. Agora cada lado confirma ("Swap done") e a troca
-- só vira 'concluida' quando as duas confirmações existem. Quem confirmou pode desfazer enquanto
-- a outra pessoa não confirmar. A primeira confirmação avisa a outra pessoa (aviso 'troca-confirmar').

alter table public.trocas add column if not exists solicitante_confirmou_em timestamptz;
alter table public.trocas add column if not exists dono_confirmou_em timestamptz;

alter table public.avisos drop constraint avisos_tipo_check;
alter table public.avisos add constraint avisos_tipo_check
  check (tipo in ('livro-alterado-por-dev', 'pedido-de-troca', 'troca-aceita', 'troca-concluida', 'troca-cancelada', 'troca-confirmar'));

-- ---------- Confirmar que a troca foi feita (os dois precisam) ----------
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
  select l.titulo into titulo from public.pedidos_troca p join public.livros l on l.isbn13 = p.isbn13 where p.id = t.pedido_id;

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
    delete from public.avisos where referencia_id = t.id and tipo = 'troca-confirmar' and lido_em is null;
    insert into public.avisos (user_id, tipo, titulo_livro, referencia_id) values (outro, 'troca-concluida', left(titulo, 300), t.id);
    return jsonb_build_object('status', 'concluida', 'aguardando', false);
  end if;

  if not ja then
    insert into public.avisos (user_id, tipo, titulo_livro, referencia_id) values (outro, 'troca-confirmar', left(titulo, 300), t.id);
  end if;
  return jsonb_build_object('status', 'combinando', 'aguardando', true);
end;
$$;

-- ---------- Desfazer a minha confirmação (enquanto a outra pessoa não confirmou) ----------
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
  delete from public.avisos where user_id = outro and referencia_id = t.id and tipo = 'troca-confirmar' and lido_em is null;
  return jsonb_build_object('status', 'combinando');
end;
$$;

-- ---------- Cancelar: também limpa o aviso de confirmação que ficou pendente ----------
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
  update public.exemplares set disponivel = true where id in (t.exemplar_solicitante_id, t.exemplar_dono_id);
  outro := case when t.solicitante_id = eu then t.dono_id else t.solicitante_id end;
  select l.titulo into titulo from public.pedidos_troca p join public.livros l on l.isbn13 = p.isbn13 where p.id = t.pedido_id;
  delete from public.avisos where referencia_id = t.id and tipo = 'troca-confirmar' and lido_em is null;
  insert into public.avisos (user_id, tipo, titulo_livro, referencia_id) values (outro, 'troca-cancelada', left(titulo, 300), t.id);
  return jsonb_build_object('status', 'cancelada');
end;
$$;

-- ---------- minhas_trocas: diz quem já confirmou ----------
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
                                     where d.troca_id = t.id and d.denunciante_id = eu and d.status = 'aberta'),
               'eu_confirmei', case when t.solicitante_id = eu then t.solicitante_confirmou_em is not null else t.dono_confirmou_em is not null end,
               'outra_confirmou', case when t.solicitante_id = eu then t.dono_confirmou_em is not null else t.solicitante_confirmou_em is not null end) as x
        from public.trocas t
       where eu in (t.solicitante_id, t.dono_id)
       order by t.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;

revoke execute on function public.desfazer_confirmacao(uuid) from public, anon;
grant execute on function public.desfazer_confirmacao(uuid) to authenticated;
