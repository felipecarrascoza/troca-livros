-- Troca-Livros: ao pedir um livro, TODOS os livros disponíveis para troca de quem pede
-- passam a ser oferecidos automaticamente (antes a pessoa marcava de 1 a 10).
--
-- * pedir_troca(p_isbn) monta a lista sozinha, no momento do pedido: todos os exemplares
--   do solicitante que estão disponíveis e com oferta 'troca' ou 'ambos' (doação pura fica de fora),
--   menos exemplares do próprio livro pedido. Sem limite de 10.
-- * Sem nenhum livro assim: erro 'sem-livros-para-oferecer'.
-- * Livros cadastrados DEPOIS do pedido não entram nesse pedido (a lista é a do momento do pedido).
-- * meus_convites() já mostra só os oferecidos que ainda estão disponíveis; responder_convite()
--   já confere isso na hora de aceitar. Nada muda neles.

drop function if exists public.pedir_troca(text, uuid[]);

create or replace function public.pedir_troca(p_isbn text)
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

  -- tudo o que eu tenho disponível para troca (menos o próprio livro pedido)
  select coalesce(array_agg(e.id order by e.criado_em, e.id), '{}') into ofer
    from public.exemplares e
   where e.dono_id = eu and e.disponivel and e.oferta in ('troca', 'ambos') and e.isbn13 <> p_isbn;
  if cardinality(ofer) < 1 then raise exception 'sem-livros-para-oferecer' using errcode = 'P0001'; end if;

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
  return jsonb_build_object('pedido_id', pedido, 'convites', n_convites, 'ja_existia', false, 'oferecidos', cardinality(ofer));
end;
$$;

revoke execute on function public.pedir_troca(text) from public, anon;
grant execute on function public.pedir_troca(text) to authenticated;
