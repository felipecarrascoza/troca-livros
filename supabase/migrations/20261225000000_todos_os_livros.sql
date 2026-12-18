-- Troca-Livros: lista de TODOS os livros disponíveis, em ordem alfabética (botão "Show all books" da home).
-- Mesmas regras de buscar_livros: só exemplares disponíveis que NÃO são da própria pessoa, e só com login.
-- Mesmo formato de resposta ({ itens: [...], mais: bool }), para a home reaproveitar as caixas e o "Load more".
-- Ordem: título sem acento e sem diferenciar maiúsculas; empate desempata pelo id do exemplar (ordem estável).

create or replace function public.todos_os_livros(p_limite integer default 24, p_pular integer default 0)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  lim integer;
  pul integer;
  resultado jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Login necessário.' using errcode = '42501';
  end if;
  lim := least(greatest(coalesce(p_limite, 24), 1), 48);
  pul := greatest(coalesce(p_pular, 0), 0);

  with ordenados as (
    select e.id as exemplar, e.oferta,
           l.isbn13, l.titulo, l.autores, l.paginas, l.capa_url, l.generos, l.idioma,
           row_number() over (order by extensions.unaccent(lower(l.titulo)), e.id) as pos
      from public.exemplares e
      join public.livros l on l.isbn13 = e.isbn13
     where e.disponivel
       and e.dono_id <> (select auth.uid())
  ), pagina as (
    select * from ordenados where pos > pul and pos <= pul + lim + 1
  )
  select jsonb_build_object(
           'itens', coalesce((select jsonb_agg(jsonb_build_object(
                      'exemplar', a.exemplar, 'isbn13', a.isbn13, 'titulo', a.titulo, 'autores', a.autores,
                      'paginas', a.paginas, 'capa_url', a.capa_url, 'generos', a.generos,
                      'idioma', a.idioma, 'oferta', a.oferta) order by a.pos)
                    from pagina a where a.pos <= pul + lim), '[]'::jsonb),
           'mais', (select count(*) from pagina) > lim)
    into resultado;
  return resultado;
end;
$$;
revoke execute on function public.todos_os_livros(integer, integer) from public, anon;
grant execute on function public.todos_os_livros(integer, integer) to authenticated;
comment on function public.todos_os_livros(integer, integer) is
  'Todos os exemplares disponiveis de outras pessoas, em ordem alfabetica de titulo. Paginado (limite ate 48).';
