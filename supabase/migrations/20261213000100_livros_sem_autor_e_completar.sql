-- Troca-Livros: (1) livro SEM AUTOR e (2) completar dados que faltam num livro do catálogo.
--
-- 1) sem_autor: alguns livros não mostram ou não têm autor (obras coletivas, anônimas...).
--    A pessoa marca "este livro não tem autor"; guardamos isso em vez de deixar o campo vazio,
--    porque "vazio" também pode significar "ninguém informou".
-- 2) completar_livro(): se o livro já está no catálogo mas faltam autor, editora, ano ou páginas,
--    quem está cadastrando o exemplar pode PREENCHER o que falta. A função só preenche campos
--    VAZIOS: nunca troca um valor que já existe (o título e a capa também não mudam).

alter table public.livros add column sem_autor boolean not null default false;

alter table public.livros add constraint livros_sem_autor_sem_texto
  check (not sem_autor or autores is null);

-- Quem cadastra um livro novo também pode informar o sem_autor
grant insert (sem_autor) on public.livros to authenticated;

create or replace function public.completar_livro(
  p_isbn13 text,
  p_autores text default null,
  p_sem_autor boolean default false,
  p_editora text default null,
  p_ano smallint default null,
  p_paginas smallint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  autores_limpo text := nullif(trim(coalesce(p_autores, '')), '');
  editora_limpa text := nullif(trim(coalesce(p_editora, '')), '');
begin
  -- só quem está logado e já terminou o próprio cadastro (tem nome)
  if uid is null or not exists (select 1 from public.perfis p where p.id = uid and p.nome is not null) then
    raise exception 'Finish your sign-up first.' using errcode = '42501';
  end if;

  update public.livros l set
    -- autor: só se ainda não há autor nem a marca "sem autor"
    autores = case when l.autores is null and not l.sem_autor then autores_limpo else l.autores end,
    sem_autor = case when l.autores is null and not l.sem_autor and autores_limpo is null and coalesce(p_sem_autor, false)
                     then true else l.sem_autor end,
    editora = coalesce(l.editora, editora_limpa),
    ano = coalesce(l.ano, p_ano),
    paginas = coalesce(l.paginas, p_paginas)
  where l.isbn13 = p_isbn13;
  -- as regras da tabela (tamanhos, anos entre 1400 e 2100, páginas de 1 a 20000) continuam valendo
end;
$$;

-- só quem está logado chama (e a função ainda confere o perfil)
revoke execute on function public.completar_livro(text, text, boolean, text, smallint, smallint) from public, anon;
grant execute on function public.completar_livro(text, text, boolean, text, smallint, smallint) to authenticated;
