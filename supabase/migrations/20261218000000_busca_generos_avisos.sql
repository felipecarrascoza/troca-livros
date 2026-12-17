-- Troca-Livros: busca de livros na tela inicial.
--  * livros ganha gênero (lista fixa, 1 a 2 por livro) e idioma, salvos no catálogo (a descrição já
--    existia, veja 20261213000200). O catálogo é compartilhado: quem está logado vê tudo.
--  * avisos: quando um dev altera um livro, quem cadastrou recebe um aviso
--  * buscas: histórico de pesquisa de cada pessoa (só a própria vê)
--  * funções: buscar_livros, ofertas_para_mim, registrar_busca,
--    completar_classificacao, dev_livros e dev_editar_livro

create extension if not exists unaccent with schema extensions;

-- ---------- Catálogo: gênero e idioma ----------
alter table public.livros
  add column generos text[] not null default '{}'
    check (
      generos <@ array['fiction','fantasy','science-fiction','mystery-thriller','romance','horror',
                       'adventure','young-adult','classics','non-fiction','biography','history',
                       'science','textbook','comics-manga']::text[]
      and cardinality(generos) <= 2
      and (cardinality(generos) < 2 or generos[1] <> generos[2])),
  add column idioma text
    check (idioma is null or idioma in ('pt','en','es','fr','de','it','other'));

create index livros_generos_idx on public.livros using gin (generos);

-- Quem cadastra um livro novo precisa escolher 1 ou 2 gêneros (os livros antigos ficam como estão)
drop policy livros_criar on public.livros;
create policy livros_criar on public.livros
  for insert to authenticated
  with check (
    (select auth.uid()) = criado_por
    and cardinality(generos) between 1 and 2
    and exists (select 1 from public.perfis p
                where p.id = (select auth.uid()) and p.nome is not null));

grant insert (generos, idioma) on public.livros to authenticated;

-- ---------- Avisos ----------
create table public.avisos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('livro-alterado-por-dev')),
  isbn13 text,
  titulo_livro text check (titulo_livro is null or char_length(titulo_livro) <= 300),
  campos text[] not null default '{}',
  criado_em timestamptz not null default now(),
  lido_em timestamptz
);

create index avisos_user_id_criado_em_idx on public.avisos (user_id, criado_em desc);

alter table public.avisos enable row level security;

create policy avisos_ver_proprios on public.avisos
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy avisos_marcar_lido on public.avisos
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- O site só LÊ e dispensa avisos; quem cria é a função dev_editar_livro
revoke all on public.avisos from anon, authenticated;
grant select on public.avisos to authenticated;
grant update (lido_em) on public.avisos to authenticated;

-- ---------- Histórico de buscas ----------
create table public.buscas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  termo text not null check (char_length(termo) between 1 and 100),
  criado_em timestamptz not null default now()
);

create index buscas_user_id_criado_em_idx on public.buscas (user_id, criado_em desc);

alter table public.buscas enable row level security;

create policy buscas_ver_proprias on public.buscas
  for select to authenticated using ((select auth.uid()) = user_id);
create policy buscas_criar_proprias on public.buscas
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy buscas_apagar_proprias on public.buscas
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.buscas from anon, authenticated;
grant select, delete on public.buscas to authenticated;
grant insert (termo) on public.buscas to authenticated;

-- Guarda uma busca: tira a repetida (sem ligar para maiúsculas), põe no topo e mantém só as 30 últimas
create or replace function public.registrar_busca(p_termo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t text := btrim(coalesce(p_termo, ''));
begin
  if (select auth.uid()) is null or char_length(t) < 1 or char_length(t) > 100 then
    return;
  end if;
  delete from public.buscas where user_id = (select auth.uid()) and lower(termo) = lower(t);
  insert into public.buscas (termo) values (t);
  delete from public.buscas
   where user_id = (select auth.uid())
     and id not in (select b.id from public.buscas b
                    where b.user_id = (select auth.uid())
                    order by b.criado_em desc limit 30);
end;
$$;

-- ---------- Busca de livros (as ofertas de TODOS os outros alunos) ----------
-- Devolve {itens: [...], mais: true/false}. Um item por exemplar disponível que não é meu.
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

-- ---------- Ofertas para mim: metade "parecidas com o que eu tenho", metade variadas, tudo misturado ----------
create or replace function public.ofertas_para_mim(p_limite integer default 24)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  lim integer := least(greatest(coalesce(p_limite, 24), 2), 48);
  meus text[];
  n_s integer;
  n_d integer;
  d_take integer;
  s_take integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Login necessário.' using errcode = '42501';
  end if;

  -- gêneros dos livros que EU cadastrei (por enquanto é isso que define o "parecido"; o algoritmo vem depois)
  select coalesce(array_agg(distinct s.g), '{}') into meus
    from (select unnest(l.generos) as g
            from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
           where e.dono_id = (select auth.uid())) s;

  select count(*) filter (where l.generos && meus),
         count(*) filter (where not (l.generos && meus))
    into n_s, n_d
    from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
   where e.disponivel and e.dono_id <> (select auth.uid());

  -- 50% / 50%, e se um lado não tiver o bastante, o outro completa
  d_take := least(n_d, greatest(lim - lim / 2, lim - n_s));
  s_take := least(n_s, lim - d_take);

  return coalesce((
    select jsonb_agg(u.item order by random())
      from (
        (select jsonb_build_object('exemplar', a.id, 'isbn13', a.isbn13, 'titulo', a.titulo, 'autores', a.autores,
                'paginas', a.paginas, 'capa_url', a.capa_url, 'generos', a.generos,
                'idioma', a.idioma, 'oferta', a.oferta) as item
           from (select e.id, e.oferta, l.isbn13, l.titulo, l.autores, l.paginas, l.capa_url, l.generos, l.idioma
                   from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
                  where e.disponivel and e.dono_id <> (select auth.uid()) and l.generos && meus
                  order by random() limit s_take) a)
        union all
        (select jsonb_build_object('exemplar', b.id, 'isbn13', b.isbn13, 'titulo', b.titulo, 'autores', b.autores,
                'paginas', b.paginas, 'capa_url', b.capa_url, 'generos', b.generos,
                'idioma', b.idioma, 'oferta', b.oferta)
           from (select e.id, e.oferta, l.isbn13, l.titulo, l.autores, l.paginas, l.capa_url, l.generos, l.idioma,
                        row_number() over (partition by coalesce(l.generos[1], '-') order by random()) as rg
                   from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
                  where e.disponivel and e.dono_id <> (select auth.uid()) and not (l.generos && meus)) b
          order by b.rg, random() limit d_take)
      ) u), '[]'::jsonb);
end;
$$;

-- ---------- Quem tem o exemplar completa o gênero e o idioma que estão vazios ----------
-- (autor, editora, ano, páginas e descrição vazios continuam sendo completados por completar_livro)
create or replace function public.completar_classificacao(
  p_isbn13 text, p_generos text[] default null, p_idioma text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.livros;
begin
  if (select auth.uid()) is null then
    raise exception 'Login necessário.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.exemplares e where e.isbn13 = p_isbn13 and e.dono_id = (select auth.uid())) then
    raise exception 'Você não tem esse livro.' using errcode = '42501';
  end if;
  update public.livros l set
    generos = case when cardinality(l.generos) = 0 and p_generos is not null and cardinality(p_generos) between 1 and 2
                   then p_generos else l.generos end,
    idioma = coalesce(l.idioma, nullif(p_idioma, ''))
   where l.isbn13 = p_isbn13
  returning * into r;
  return jsonb_build_object('generos', r.generos, 'idioma', r.idioma);
end;
$$;

-- ---------- Devs: ver e editar TODOS os livros ----------
create or replace function public.dev_livros()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_dev();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'isbn13', l.isbn13, 'titulo', l.titulo, 'autores', l.autores, 'sem_autor', l.sem_autor, 'editora', l.editora,
             'ano', l.ano, 'paginas', l.paginas, 'capa_url', l.capa_url, 'generos', l.generos,
             'idioma', l.idioma, 'descricao', l.descricao, 'fonte', l.fonte, 'criado_em', l.criado_em,
             'exemplares', (select count(*) from public.exemplares e where e.isbn13 = l.isbn13))
           order by l.criado_em desc, l.isbn13)
      from public.livros l), '[]'::jsonb);
end;
$$;

-- Só mexe nos campos que vierem em p_dados. Se algo mudou e o livro foi cadastrado por outra pessoa,
-- essa pessoa recebe um aviso ("um desenvolvedor alterou o seu livro").
create or replace function public.dev_editar_livro(p_isbn text, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  antigo public.livros;
  novo public.livros;
  campos text[] := '{}';
begin
  perform public.exigir_dev();
  select * into antigo from public.livros where isbn13 = p_isbn for update;
  if not found then
    raise exception 'Livro não encontrado.' using errcode = 'P0002';
  end if;

  update public.livros l set
    titulo = case when p_dados ? 'titulo' then btrim(p_dados ->> 'titulo') else l.titulo end,
    autores = case when p_dados ? 'autores' then nullif(btrim(p_dados ->> 'autores'), '') else l.autores end,
    sem_autor = case when p_dados ? 'autores' and nullif(btrim(p_dados ->> 'autores'), '') is not null then false else l.sem_autor end,
    editora = case when p_dados ? 'editora' then nullif(btrim(p_dados ->> 'editora'), '') else l.editora end,
    ano = case when p_dados ? 'ano' then nullif(btrim(p_dados ->> 'ano'), '')::smallint else l.ano end,
    paginas = case when p_dados ? 'paginas' then nullif(btrim(p_dados ->> 'paginas'), '')::smallint else l.paginas end,
    capa_url = case when p_dados ? 'capa_url' then nullif(btrim(p_dados ->> 'capa_url'), '') else l.capa_url end,
    idioma = case when p_dados ? 'idioma' then nullif(btrim(p_dados ->> 'idioma'), '') else l.idioma end,
    descricao = case when p_dados ? 'descricao' then nullif(btrim(p_dados ->> 'descricao'), '') else l.descricao end,
    generos = case when p_dados ? 'generos'
                   then coalesce(array(select jsonb_array_elements_text(p_dados -> 'generos')), '{}'::text[])
                   else l.generos end
   where l.isbn13 = p_isbn
  returning * into novo;

  if novo.titulo is distinct from antigo.titulo then campos := array_append(campos, 'title'); end if;
  if novo.autores is distinct from antigo.autores then campos := array_append(campos, 'author'); end if;
  if novo.editora is distinct from antigo.editora then campos := array_append(campos, 'publisher'); end if;
  if novo.ano is distinct from antigo.ano then campos := array_append(campos, 'year'); end if;
  if novo.paginas is distinct from antigo.paginas then campos := array_append(campos, 'pages'); end if;
  if novo.capa_url is distinct from antigo.capa_url then campos := array_append(campos, 'cover'); end if;
  if novo.generos is distinct from antigo.generos then campos := array_append(campos, 'genre'); end if;
  if novo.idioma is distinct from antigo.idioma then campos := array_append(campos, 'language'); end if;
  if novo.descricao is distinct from antigo.descricao then campos := array_append(campos, 'description'); end if;

  if cardinality(campos) > 0 and novo.criado_por is not null and novo.criado_por <> (select auth.uid()) then
    insert into public.avisos (user_id, tipo, isbn13, titulo_livro, campos)
    values (novo.criado_por, 'livro-alterado-por-dev', novo.isbn13, novo.titulo, campos);
  end if;

  return jsonb_build_object('mudou', to_jsonb(campos), 'avisou', cardinality(campos) > 0 and novo.criado_por is not null and novo.criado_por <> (select auth.uid()));
end;
$$;

-- Quem pode chamar: só quem fez login (as funções de dev recusam quem não é dev logo na primeira linha)
revoke execute on function public.registrar_busca(text) from public, anon;
revoke execute on function public.buscar_livros(text, text[], integer, integer, text[], text, integer, integer) from public, anon;
revoke execute on function public.ofertas_para_mim(integer) from public, anon;
revoke execute on function public.completar_classificacao(text, text[], text) from public, anon;
revoke execute on function public.dev_livros() from public, anon;
revoke execute on function public.dev_editar_livro(text, jsonb) from public, anon;
grant execute on function public.registrar_busca(text) to authenticated;
grant execute on function public.buscar_livros(text, text[], integer, integer, text[], text, integer, integer) to authenticated;
grant execute on function public.ofertas_para_mim(integer) to authenticated;
grant execute on function public.completar_classificacao(text, text[], text) to authenticated;
grant execute on function public.dev_livros() to authenticated;
grant execute on function public.dev_editar_livro(text, jsonb) to authenticated;
