-- Troca-Livros: o painel dos devs passa a mostrar o NÚMERO EXATO de contas em cada grupo
-- (ano escolar, programa e período). Antes, grupos com menos de 5 alunos vinham sem número
-- ("few"). O painel só é aberto por devs (exigir_dev() continua valendo), e a tela de contas
-- (dev-contas.html) já mostra primeiro nome e grade de cada aluno, então esconder o número
-- não protegia mais ninguém. Só mudou o cálculo de por_ano, por_programa e por_periodo.

create or replace function public.dev_resumo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_dev();
  return jsonb_build_object(
    'gerado_em', now(),
    'contas', (select count(*) from public.perfis p where not public.eh_dev(p.id)),
    'perfis_completos', (select count(*) from public.perfis p where p.nome is not null and not public.eh_dev(p.id)),
    'ultimo_cadastro_em', (select max(p.criado_em) from public.perfis p where not public.eh_dev(p.id)),
    'cadastros_por_dia', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', d, 'total', n) order by d), '[]'::jsonb)
      from (select p.criado_em::date d, count(*) n from public.perfis p
            where p.criado_em >= now() - interval '14 days' and not public.eh_dev(p.id) group by 1) s),
    'por_ano', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', n) order by array_position(array['Sixth grade','Seventh grade','Eighth grade','Ninth grade','Tenth grade','Eleventh grade','Twelfth grade','Graduated'], g)), '[]'::jsonb)
      from (select p.ano g, count(*) n from public.perfis p where p.ano is not null and not public.eh_dev(p.id) group by 1) s),
    'por_programa', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', n) order by g), '[]'::jsonb)
      from (select p.programa g, count(*) n from public.perfis p where p.programa is not null and not public.eh_dev(p.id) group by 1) s),
    'por_periodo', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', g, 'total', n) order by g), '[]'::jsonb)
      from (select p.periodo g, count(*) n from public.perfis p where p.periodo is not null and not public.eh_dev(p.id) group by 1) s),
    'livros', (select count(*) from public.livros),
    'livros_por_fonte', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', fonte, 'total', n) order by fonte), '[]'::jsonb)
      from (select fonte, count(*) n from public.livros group by 1) s),
    'exemplares', (select count(*) from public.exemplares),
    'exemplares_disponiveis', (select count(*) from public.exemplares where disponivel),
    'exemplares_por_oferta', (
      select coalesce(jsonb_agg(jsonb_build_object('grupo', oferta, 'total', n) order by oferta), '[]'::jsonb)
      from (select oferta, count(*) n from public.exemplares group by 1) s)
  );
end;
$$;
