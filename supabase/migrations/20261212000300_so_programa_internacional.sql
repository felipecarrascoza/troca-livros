-- Troca-Livros: por enquanto só existe o programa Internacional.
-- STATUS: aplicada no banco em 12/12/2026 (depois de apagar as 2 contas de teste que eram do
-- programa Brasileiro). Para voltar, veja docs/RESTAURAR-PROGRAMA-BRASILEIRO.md.
-- Nada é apagado: a coluna "programa" continua existindo, pronta para novos programas.

alter table public.perfis drop constraint perfis_programa_check;
alter table public.perfis add constraint perfis_programa_check
  check (programa in ('Internacional'));

-- ---------------------------------------------------------------------------
-- COMO ERA ANTES (para religar o Brasileiro, em uma NOVA migração):
--
--   alter table public.perfis drop constraint perfis_programa_check;
--   alter table public.perfis add constraint perfis_programa_check
--     check (programa in ('Brasileiro', 'Internacional'));
-- ---------------------------------------------------------------------------
