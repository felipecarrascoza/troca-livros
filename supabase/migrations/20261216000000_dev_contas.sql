-- Troca-Livros: lista de contas e dos livros de cada pessoa, SÓ PARA DEVS (tela dev-contas.html).
--
-- Mostra para cada aluno: primeiro nome, ano escolar (grade), quantos livros cadastrou, trocas e doações.
-- NÃO devolve e-mail, sobrenome, senha nem horário. Devolve um código interno da conta ("conta")
-- só para a tela poder pedir a lista de livros daquela pessoa; ele não é mostrado na tela.
-- As duas funções recusam (erro 42501) quem não está na tabela devs, como dev_resumo().
--
-- TROCAS E DOAÇÕES: o site ainda não registra trocas nem doações, então as duas contagens são 0.
-- Quando existir a tabela de trocas, é só trocar os dois "0" abaixo por uma contagem dela.

create or replace function public.dev_contas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_dev();
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'conta', p.id,
        'nome', nullif(split_part(btrim(p.nome), ' ', 1), ''),
        'grade', p.ano,
        'livros', coalesce(l.n, 0),
        'trocas', 0,    -- TODO: contar trocas quando existir a tabela de trocas
        'doacoes', 0    -- TODO: contar doações quando existir a tabela de trocas
      )
      order by lower(nullif(split_part(btrim(p.nome), ' ', 1), '')) nulls last, p.criado_em, p.id
    )
    from public.perfis p
    left join (select e.dono_id, count(*) n from public.exemplares e group by e.dono_id) l on l.dono_id = p.id
    where not public.eh_dev(p.id)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.dev_livros_da_conta(p_conta uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_dev();
  -- as contas de devs não aparecem na lista, então os livros delas também não
  if p_conta is null or public.eh_dev(p_conta) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'titulo', lv.titulo,
        'autores', lv.autores,
        'oferta', e.oferta,
        'disponivel', e.disponivel,
        'criado_em', e.criado_em
      )
      order by e.criado_em desc, e.id
    )
    from public.exemplares e
    join public.livros lv on lv.isbn13 = e.isbn13
    where e.dono_id = p_conta
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.dev_contas() from public, anon;
revoke execute on function public.dev_livros_da_conta(uuid) from public, anon;
grant execute on function public.dev_contas() to authenticated;
grant execute on function public.dev_livros_da_conta(uuid) to authenticated;

comment on function public.dev_contas() is 'Só devs. Primeiro nome, grade e contagens por conta (sem e-mail nem sobrenome).';
comment on function public.dev_livros_da_conta(uuid) is 'Só devs. Livros que uma conta cadastrou (título, autor, oferta, disponível, data).';
