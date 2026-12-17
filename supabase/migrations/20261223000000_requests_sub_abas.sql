-- ==========================================================
-- Requests em 3 sub-abas (New, Ongoing, Past requests): mudanças no banco
--
-- 1) Recusar um convite (Decline) APAGA o convite, em vez de guardar "recusado".
--    Um pedido vai para todos os donos do livro: só o convite de quem recusou some.
--    Se não sobrar nenhum convite pendente, o pedido inteiro é apagado também.
-- 2) As mensagens de uma troca terminada (concluída ou cancelada) são apagadas
--    7 DIAS depois do fim, menos as de trocas que têm denúncia (essas ficam para os devs).
--    Os 7 dias dão tempo para alguém denunciar uma conversa ruim depois do fim.
--    Um agendamento (pg_cron) roda todo dia às 06:30 (UTC).
-- 3) minhas_trocas() passa a devolver concluida_em, encerrada_em e tem_denuncia (para a sub-aba Past requests).
--
-- SÓ DAQUI PARA FRENTE: convites já recusados e chats de trocas que terminaram ANTES desta
-- migração não são apagados (encerrada_em fica vazio nelas, e a limpeza ignora quem não tem data).
-- Para apagar o que já existe, é preciso um pedido explícito (são dados reais).
-- ==========================================================

-- ---------- 1) quando a troca terminou ----------
alter table public.trocas add column if not exists encerrada_em timestamptz;

create or replace function public.marcar_fim_da_troca()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'combinando' and new.status in ('concluida', 'cancelada') and new.encerrada_em is null then
    new.encerrada_em := now();
  end if;
  return new;
end;
$$;
revoke execute on function public.marcar_fim_da_troca() from public, anon, authenticated;

drop trigger if exists trocas_marcar_fim on public.trocas;
create trigger trocas_marcar_fim
  before update of status on public.trocas
  for each row execute function public.marcar_fim_da_troca();

-- ---------- 2) recusar apaga ----------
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
    -- recusar APAGA o convite (e o aviso dele), em vez de marcar 'recusado'
    delete from public.avisos where tipo = 'pedido-de-troca' and referencia_id = conv.id;
    delete from public.convites_troca where id = conv.id;
    -- sem nenhum convite pendente, o pedido não tem mais como ser atendido: ele também é apagado
    -- (ofertas_pedido e convites encerrados saem junto, por "on delete cascade")
    if not exists (select 1 from public.convites_troca c where c.pedido_id = ped.id and c.status = 'pendente') then
      delete from public.pedidos_troca where id = ped.id;
      return jsonb_build_object('status', 'apagado', 'pedido_apagado', true);
    end if;
    return jsonb_build_object('status', 'apagado', 'pedido_apagado', false);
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

-- ---------- 3) limpeza dos chats antigos ----------
create or replace function public.apagar_chats_antigos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.mensagens m
   using public.trocas t
   where m.troca_id = t.id
     and t.status in ('concluida', 'cancelada')
     and t.encerrada_em is not null
     and t.encerrada_em < now() - interval '7 days'
     and not exists (select 1 from public.denuncias_troca d where d.troca_id = t.id);
  get diagnostics n = row_count;
  return n;
end;
$$;
-- ninguém chama pela API: só o agendamento (que roda como dono do banco)
revoke execute on function public.apagar_chats_antigos() from public, anon, authenticated;

select cron.unschedule('apagar-chats-antigos') where exists (select 1 from cron.job where jobname = 'apagar-chats-antigos');
select cron.schedule('apagar-chats-antigos', '30 6 * * *', $cron$select public.apagar_chats_antigos();$cron$);

-- ---------- 4) minhas_trocas com as datas do fim ----------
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
               'concluida_em', t.concluida_em, 'encerrada_em', t.encerrada_em,
               'outra_pessoa', public.primeiro_nome(case when t.solicitante_id = eu then t.dono_id else t.solicitante_id end),
               'eu_pedi', t.solicitante_id = eu,
               'livro_que_eu_dou', (select jsonb_build_object('titulo', l.titulo, 'capa_url', l.capa_url)
                                      from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
                                     where e.id = case when t.solicitante_id = eu then t.exemplar_solicitante_id else t.exemplar_dono_id end),
               'livro_que_eu_recebo', (select jsonb_build_object('titulo', l.titulo, 'capa_url', l.capa_url)
                                         from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
                                        where e.id = case when t.solicitante_id = eu then t.exemplar_dono_id else t.exemplar_solicitante_id end),
               'ultima_mensagem_em', (select max(m.criado_em) from public.mensagens m where m.troca_id = t.id),
               'tem_denuncia', exists (select 1 from public.denuncias_troca d where d.troca_id = t.id),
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
