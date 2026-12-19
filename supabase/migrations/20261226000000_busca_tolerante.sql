-- Troca-Livros: a busca aceita erros de digitação ("Don Cliffton" acha "Don Clifton").
--
-- Como decide (função buscar_livros):
--   1) "exato": o texto digitado aparece inteiro no título/autor/editora (sem acento, sem maiúsculas)
--      ou bate com o ISBN, como antes. Esses livros vêm primeiro.
--   2) "parecido": cada palavra do texto, com 4 letras ou mais, tem uma palavra parecida (pg_trgm,
--      semelhança >= 0,5) no título/autor/editora; palavras com até 3 letras precisam aparecer exatas.
--      TODAS as palavras do texto precisam bater.
-- Ordem: exatos, depois os mais parecidos, e os mais novos desempatam.
-- A resposta ganha o campo "aproximada": true quando NENHUM livro bateu exato (só parecidos).
-- Não muda tabelas nem dados, só a função (create or replace mantém as permissões).

create extension if not exists pg_trgm with schema extensions;

create or replace function public.buscar_livros(
  p_termo text default null,
  p_generos text[] default null,
  p_pag_min integer default null,
  p_pag_max integer default null,
  p_idiomas text[] default null,
  p_oferta text default null,
  p_limite integer default 24,
  p_pular integer default 0
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  t text;
  tn text;
  pw text[];
  digitos text;
  lim integer;
  pul integer;
  limite_parecido constant real := 0.5;
  resultado jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Login necessário.' using errcode = '42501';
  end if;
  t := nullif(left(btrim(coalesce(p_termo, '')), 100), '');
  digitos := upper(regexp_replace(coalesce(t, ''), '[^0-9Xx]', '', 'g'));
  lim := least(greatest(coalesce(p_limite, 24), 1), 48);
  pul := greatest(coalesce(p_pular, 0), 0);
  tn := extensions.unaccent(lower(coalesce(t, '')));
  pw := coalesce(array(select w from unnest(regexp_split_to_array(tn, '[^a-z0-9]+')) as w where w <> ''), '{}');

  with cand as (
    select e.id as exemplar, e.oferta, e.criado_em,
           l.isbn13, l.titulo, l.autores, l.paginas, l.capa_url, l.generos, l.idioma,
           extensions.unaccent(lower(l.titulo || ' ' || coalesce(l.autores, '') || ' ' || coalesce(l.editora, ''))) as d
      from public.exemplares e
      join public.livros l on l.isbn13 = e.isbn13
     where e.disponivel
       and e.dono_id <> (select auth.uid())
       and (p_generos is null or cardinality(p_generos) = 0 or l.generos && p_generos)
       and (p_pag_min is null or l.paginas >= p_pag_min)
       and (p_pag_max is null or l.paginas <= p_pag_max)
       and (p_idiomas is null or cardinality(p_idiomas) = 0 or l.idioma = any (p_idiomas))
       and (p_oferta is null or p_oferta = '' or e.oferta = 'ambos' or e.oferta = p_oferta)
  ),
  marcados as (
    select c.*,
           (t is null
            or strpos(c.d, tn) > 0
            or (length(digitos) >= 4 and length(digitos) <> 10 and c.isbn13 like '%' || digitos || '%')
            or (length(digitos) = 10 and c.isbn13 like '978' || left(digitos, 9) || '_')) as exato
      from cand c
  ),
  pontuados as (
    select m.*, case when m.exato then 1.0::real else f.media end as pontos
      from marcados m
      cross join lateral (
        select coalesce(min(x.melhor), 0)::real as pior, coalesce(avg(x.melhor), 0)::real as media
          from unnest(pw) as w(palavra)
          cross join lateral (
            select case
                     when strpos(m.d, w.palavra) > 0 then 1.0
                     when length(w.palavra) >= 4 then
                       coalesce((select max(extensions.similarity(w.palavra, dw))
                                   from unnest(regexp_split_to_array(m.d, '[^a-z0-9]+')) as dw
                                  where dw <> ''), 0)
                     else 0
                   end as melhor
          ) x
      ) f
     where m.exato or (cardinality(pw) > 0 and f.pior >= limite_parecido)
  ),
  ordenados as (
    select p.*, row_number() over (order by (not p.exato), p.pontos desc, p.criado_em desc, p.exemplar) as pos
      from pontuados p
  )
  select jsonb_build_object(
           'itens', coalesce((select jsonb_agg(jsonb_build_object(
                      'exemplar', o.exemplar, 'isbn13', o.isbn13, 'titulo', o.titulo, 'autores', o.autores,
                      'paginas', o.paginas, 'capa_url', o.capa_url, 'generos', o.generos,
                      'idioma', o.idioma, 'oferta', o.oferta) order by o.pos)
                    from ordenados o where o.pos > pul and o.pos <= pul + lim), '[]'::jsonb),
           'mais', (select count(*) from ordenados o where o.pos > pul) > lim,
           'aproximada', t is not null
                         and exists (select 1 from ordenados)
                         and not exists (select 1 from ordenados o where o.exato))
    into resultado;
  return resultado;
end;
$$;

revoke execute on function public.buscar_livros(text, text[], integer, integer, text[], text, integer, integer) from public, anon;
grant execute on function public.buscar_livros(text, text[], integer, integer, text[], text, integer, integer) to authenticated;
