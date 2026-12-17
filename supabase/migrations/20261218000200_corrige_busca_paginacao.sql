-- Corrige a paginação de buscar_livros: com deslocamento (p_pular), a numeração das linhas
-- começa em p_pular + 1, então o corte precisa ser pos <= p_pular + p_limite.

create or replace function public.buscar_livros(
  p_termo text default null,
  p_generos text[] default null,
  p_pag_min integer default null,
  p_pag_max integer default null,
  p_idiomas text[] default null,
  p_oferta text default null,
  p_limite integer default 24,
  p_pular integer default 0)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  t text;
  digitos text;
  lim integer;
  pul integer;
  resultado jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Login necessário.' using errcode = '42501';
  end if;
  t := nullif(left(btrim(coalesce(p_termo, '')), 100), '');
  digitos := upper(regexp_replace(coalesce(t, ''), '[^0-9Xx]', '', 'g'));
  lim := least(greatest(coalesce(p_limite, 24), 1), 48);
  pul := greatest(coalesce(p_pular, 0), 0);

  with achados as (
    select e.id as exemplar, e.oferta, e.criado_em,
           l.isbn13, l.titulo, l.autores, l.paginas, l.capa_url, l.generos, l.idioma,
           row_number() over (order by e.criado_em desc, e.id) as pos
      from public.exemplares e
      join public.livros l on l.isbn13 = e.isbn13
     where e.disponivel
       and e.dono_id <> (select auth.uid())
       and (t is null
            or strpos(extensions.unaccent(lower(l.titulo || ' ' || coalesce(l.autores, '') || ' ' || coalesce(l.editora, ''))),
                      extensions.unaccent(lower(t))) > 0
            or (length(digitos) >= 4 and length(digitos) <> 10 and l.isbn13 like '%' || digitos || '%')
            or (length(digitos) = 10 and l.isbn13 like '978' || left(digitos, 9) || '_'))
       and (p_generos is null or cardinality(p_generos) = 0 or l.generos && p_generos)
       and (p_pag_min is null or l.paginas >= p_pag_min)
       and (p_pag_max is null or l.paginas <= p_pag_max)
       and (p_idiomas is null or cardinality(p_idiomas) = 0 or l.idioma = any (p_idiomas))
       and (p_oferta is null or p_oferta = '' or e.oferta = 'ambos' or e.oferta = p_oferta)
     order by e.criado_em desc, e.id
     limit lim + 1 offset pul
  )
  select jsonb_build_object(
           'itens', coalesce((select jsonb_agg(jsonb_build_object(
                      'exemplar', a.exemplar, 'isbn13', a.isbn13, 'titulo', a.titulo, 'autores', a.autores,
                      'paginas', a.paginas, 'capa_url', a.capa_url, 'generos', a.generos,
                      'idioma', a.idioma, 'oferta', a.oferta) order by a.pos)
                    from achados a where a.pos <= pul + lim), '[]'::jsonb),
           'mais', (select count(*) from achados) > lim)
    into resultado;
  return resultado;
end;
$$;

revoke execute on function public.buscar_livros(text, text[], integer, integer, text[], text, integer, integer) from public, anon;
grant execute on function public.buscar_livros(text, text[], integer, integer, text[], text, integer, integer) to authenticated;
