-- Troca-Livros: junta duas mudanças em `minhas_trocas()`.
-- A migração `20261223000000_requests_sub_abas.sql` (Requests com New / Ongoing / Past)
-- redefiniu `minhas_trocas()` com `concluida_em`, `encerrada_em` e `tem_denuncia`, mas sem o
-- campo `tipo` ('troca' ou 'doacao') que as doações precisam. Esta migração devolve os dois.
--
-- ORDEM: rode DEPOIS de `20261223000000_requests_sub_abas.sql` (ela cria `trocas.encerrada_em`).
-- Rodar antes dá erro de coluna inexistente; rodar só a de Requests e esquecer esta tira o `tipo`
-- e as doações aparecem como trocas na tela.

create or replace function public.minhas_trocas()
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
      select t.criado_em as criado,
             jsonb_build_object(
               'id', t.id, 'status', t.status, 'tipo', (select p.tipo from public.pedidos_troca p where p.id = t.pedido_id), 'criado_em', t.criado_em,
               'concluida_em', t.concluida_em, 'encerrada_em', t.encerrada_em,
               'outra_pessoa', public.primeiro_nome(case when t.solicitante_id = eu then t.dono_id else t.solicitante_id end),
               'eu_pedi', t.solicitante_id = eu,
               'livro_que_eu_dou', (select jsonb_build_object('titulo', l.titulo, 'capa_url', l.capa_url)
                                      from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
                                     where e.id = case when t.solicitante_id = eu then t.exemplar_solicitante_id else t.exemplar_dono_id end),
               'livro_que_eu_recebo', (select jsonb_build_object('titulo', l.titulo, 'capa_url', l.capa_url)
                                         from public.exemplares e join public.livros l on l.isbn13 = e.isbn13
                                        where e.id = case when t.solicitante_id = eu then t.exemplar_dono_id else t.exemplar_solicitante_id end),
               'ultima_mensagem_em', (select max(m.criado_em) from public.mensagens m where m.troca_id = t.id),
               'tem_denuncia', exists (select 1 from public.denuncias_troca d where d.troca_id = t.id),
               'denunciei', exists (select 1 from public.denuncias_troca d
                                     where d.troca_id = t.id and d.denunciante_id = eu and d.status = 'aberta'),
               'eu_confirmei', case when t.solicitante_id = eu then t.solicitante_confirmou_em is not null else t.dono_confirmou_em is not null end,
               'outra_confirmou', case when t.solicitante_id = eu then t.dono_confirmou_em is not null else t.solicitante_confirmou_em is not null end) as x
        from public.trocas t
       where eu in (t.solicitante_id, t.dono_id)
       order by t.criado_em desc
       limit 50) s), '[]'::jsonb);
end;
$$;

revoke execute on function public.minhas_trocas() from public, anon;
grant execute on function public.minhas_trocas() to authenticated;
