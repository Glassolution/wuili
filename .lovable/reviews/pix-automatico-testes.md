# Testes da preparação revisada — 02/01/2027

Todos os testes financeiros usam dados fictícios e rede interceptada. SQL somente em PostgreSQL local (127.0.0.1:55433); não usa Lovable Cloud.

## Verificação final: 178 aprovados, zero falhas
- 111 Deno: 35 originais de Pix Automático + 23 novos de revisão + 1 limpeza paginada + 41 checkout/webhook (29 anteriores e 12 comparações novas) + 3 testes antigos de cupons/descontos + 4 reconciliação independente + 4 de recuperação do primeiro pagamento com sessão cs_.
- 42 Vitest: 6 arquivos de ciclo de assinatura/segurança já existentes.
- 26 PostgreSQL local: 24 anteriores + 2 de falha sem próxima tentativa e limpeza do aviso depois de pagar.
- 3 Python: cabeçalhos/separação dos dois patches e hashes do manifesto.
- deno check dos sete entrypoints: seis funções existentes e uma nova, sem erros.

## Comparações adicionais (não somadas de novo)
- Os mesmos 41 testes de checkout/webhook passaram contra o código atual intacto (base), sem patch.
- Os quatro testes de reconciliação passaram também com SOMENTE o patch separado aplicado à base, sem SQL ou patch automático.
- Dois patches: dry-run e aplicação sequencial em cópia isolada passaram, bytes finais iguais à preparação.

## O que não foi exercitado
- git apply --check: bloqueado pelo ambiente. Não executado e não contornado.
- Pagamento, autorização, débito, retry ou cancelamento real; sandbox real não disponível.
- Tela de adesão/continuar/fatura, que não foi alterada.
- SQL e funções de produção: não publicados/aplicados.

O SQL e o código ainda incluem a proposta NÃO APROVADA de teto de 10 dias. Testes dessa proposta não significam aprovação nem disponibilidade real.
