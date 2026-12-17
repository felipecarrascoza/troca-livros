-- Corrige dev_editar_livro: acrescentar um texto a um text[] precisa de array_append
-- (o 'campos || ...' foi lido como array e dava erro 22P02).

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
