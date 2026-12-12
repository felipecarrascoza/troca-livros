-- Troca-Livros: a mensagem de e-mail recusado passa a vir em inglês (o site é em inglês).
-- A regra é a MESMA da migração 20261212000000 (só alunos, nome.sobrenome@alunos.g12.br); muda só o texto.
-- O site (js/auth.js) reconhece "students only" para mostrar a frase certa.
-- Para voltar ao texto em português: 'Por enquanto só alunos: use o e-mail nome.sobrenome@alunos.g12.br.'

create or replace function public.checar_email_da_escola()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  e text := lower(trim(coalesce(new.email, '')));
begin
  if e ~ '^[a-z0-9]+([._-][a-z0-9]+)*@alunos\.g12\.br$'
     and split_part(e, '@', 1) like '%.%' then
    return new;
  end if;
  raise exception 'Students only for now: use your name.surname@alunos.g12.br email.'
    using errcode = 'check_violation';
end;
$$;
