-- Troca-Livros: descrição curta do livro (para a tela "Is this your book?").
--
-- A descrição vem das fontes de livros (BrasilAPI: sinopse; Google Books: description) como TEXTO
-- simples (a função consultar-isbn tira o HTML). Fica no catálogo (tabela livros).
-- Livros que já estão no catálogo sem descrição podem recebê-la pela função completar_livro(),
-- que SÓ preenche campos vazios (nunca troca um valor que já existe).

alter table public.livros add column descricao text
  check (descricao is null or char_length(descricao) <= 2000);

-- Quem cadastra um livro novo pode informar a descrição
grant insert (descricao) on public.livros to authenticated;

-- A função ganha um parâmetro novo (p_descricao): troca a versão antiga pela nova
drop function public.completar_livro(text, text, boolean, text, smallint, smallint);

create or replace function public.completar_livro(
  p_isbn13 text,
  p_autores text default null,
  p_sem_autor boolean default false,
  p_editora text default null,
  p_ano smallint default null,
  p_paginas smallint default null,
  p_descricao text default null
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
  descricao_limpa text := nullif(trim(coalesce(p_descricao, '')), '');
begin
  -- só quem está logado e já terminou o próprio cadastro (tem nome)
  if uid is null or not exists (select 1 from public.perfis p where p.id = uid and p.nome is not null) then
    raise exception 'Finish your sign-up first.' using errcode = '42501';
  end if;

  update public.livros l set
    autores = case when l.autores is null and not l.sem_autor then autores_limpo else l.autores end,
    sem_autor = case when l.autores is null and not l.sem_autor and autores_limpo is null and coalesce(p_sem_autor, false)
                     then true else l.sem_autor end,
    editora = coalesce(l.editora, editora_limpa),
    ano = coalesce(l.ano, p_ano),
    paginas = coalesce(l.paginas, p_paginas),
    descricao = coalesce(l.descricao, descricao_limpa)
  where l.isbn13 = p_isbn13;
  -- as regras da tabela (tamanhos, anos entre 1400 e 2100, páginas de 1 a 20000, descrição até 2000) valem
end;
$$;

revoke execute on function public.completar_livro(text, text, boolean, text, smallint, smallint, text) from public, anon;
grant execute on function public.completar_livro(text, text, boolean, text, smallint, smallint, text) to authenticated;
