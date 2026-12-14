-- Troca-Livros: guarda as traduções das descrições dos livros, para cada texto ser traduzido uma vez só
-- (a função traduzir-descricao consulta aqui antes de chamar o serviço de tradução).
--
-- Só a função de servidor (service role) lê e grava. A tabela tem RLS LIGADA e NENHUMA policy de propósito:
-- ninguém pelo site (anon ou authenticated) consegue ler nem mexer nela. O Supabase avisa "RLS enabled, no policy"
-- como informação: é esperado aqui.
--
-- A chave é o resumo (SHA-256) do texto original + o idioma: se a descrição mudar, o resumo muda e a
-- tradução antiga simplesmente deixa de ser usada. Nada de dados de pessoas fica aqui.

create table if not exists public.traducoes_descricao (
  hash_texto text not null check (hash_texto ~ '^[0-9a-f]{64}$'),
  idioma text not null check (idioma ~ '^[a-z]{2}$'),
  idioma_origem text check (idioma_origem is null or idioma_origem ~ '^[a-z]{2}$'),
  texto text not null check (char_length(texto) between 1 and 4000),
  motor text not null default 'mymemory' check (char_length(motor) between 1 and 40),
  criado_em timestamptz not null default now(),
  primary key (hash_texto, idioma)
);

alter table public.traducoes_descricao enable row level security;
revoke all on public.traducoes_descricao from anon, authenticated;

comment on table public.traducoes_descricao is
  'Cache das traducoes de descricoes de livros. Acesso so pela funcao traduzir-descricao (service role); RLS sem policy de proposito.';
