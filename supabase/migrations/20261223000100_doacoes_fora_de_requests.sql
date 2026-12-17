-- Troca-Livros: doações não aparecem em Requests.
-- A doação não tem convite para responder nem pedido em aberto: ela já nasce como conversa (aba Chats).
-- meus_convites() e meus_pedidos() passam a listar só pedidos do tipo 'troca'.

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
       where c.dono_id = eu and p.tipo = 'troca'
       order by c.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;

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
       where p.solicitante_id = eu and p.tipo = 'troca'
       order by p.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;
