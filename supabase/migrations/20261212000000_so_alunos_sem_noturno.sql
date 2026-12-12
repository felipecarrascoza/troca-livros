-- Troca-Livros: por enquanto o site é só para alunos, e sem o período Noturno.
-- STATUS: AINDA NÃO APLICADA NO BANCO. Antes, decidir o que fazer com a conta de professor
-- e com o aluno do Noturno que já existem (esta migração recusaria o Noturno dele).
-- Para voltar (professores e Noturno), veja docs/RESTAURAR-PROFESSORES-E-NOTURNO.md.
-- Nada é apagado: as tabelas e colunas de professor continuam existindo.

-- 1) Só e-mails de aluno criam conta (regra no servidor).
--    A regra ANTIGA (aceitava também @santanna.g12.br) está comentada no fim,
--    para copiar de volta quando os professores voltarem.
create or replace function public.checar_email_da_escola()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  e text := lower(trim(coalesce(new.email, '')));
begin
  -- mesmas regras do site: letras/números separados por . _ -, com ponto no nome
  if e ~ '^[a-z0-9]+([._-][a-z0-9]+)*@alunos\.g12\.br$'
     and split_part(e, '@', 1) like '%.%' then
    return new;
  end if;
  raise exception 'Por enquanto só alunos: use o e-mail nome.sobrenome@alunos.g12.br.'
    using errcode = 'check_violation';
end;
$$;

-- 2) O período Noturno deixa de ser aceito (Diurno e Integral continuam).
alter table public.perfis drop constraint perfis_periodo_check;
alter table public.perfis add constraint perfis_periodo_check
  check (periodo in ('Diurno', 'Integral'));

-- ---------------------------------------------------------------------------
-- COMO ERA ANTES (para religar professores e Noturno):
--
--   if e ~ '^[a-z0-9]+([._-][a-z0-9]+)*@santanna\.g12\.br$'
--      or e ~ '^[a-z0-9]+([._-][a-z0-9]+)*@alunos\.g12\.br$'
--         and split_part(e, '@', 1) like '%.%' then
--     return new;
--   end if;
--   (a mensagem era: 'Use o e-mail da escola (@alunos.g12.br ou @santanna.g12.br).')
--
--   alter table public.perfis drop constraint perfis_periodo_check;
--   alter table public.perfis add constraint perfis_periodo_check
--     check (periodo in ('Diurno', 'Integral', 'Noturno'));
-- ---------------------------------------------------------------------------
