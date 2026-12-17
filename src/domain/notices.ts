// Catálogo de avisos em pop-up (Notice_Dialog). Lógica pura, sem I/O.

import type { GenerationModeId } from '../../supabase/functions/_shared/generation-modes';

export type NoticeSource = 'generate' | 'substitute' | 'consume' | 'shopping' | 'rating' | 'nfce';

export type NoticeAction =
  | { kind: 'navigate'; label: string; href: string; params?: Record<string, string> }
  | { kind: 'retry'; label: string }
  | { kind: 'signOut'; label: string }
  | { kind: 'enableAlmostMode'; label: string }
  | { kind: 'showSaved'; label: string };

export interface Notice {
  tone: 'error' | 'warn';
  title: string;
  body: string;
  action?: NoticeAction;
}

export interface NoticeContext {
  item?: string;
  used?: number;
  limit?: number;
  resetsAt?: string;
  retryAfterS?: number;
  mode?: GenerationModeId;
  craving?: string | null;
  almostMode?: boolean;
}

const RETRY: NoticeAction = { kind: 'retry', label: 'Tentar de novo' };
const OPEN_PANTRY: NoticeAction = { kind: 'navigate', label: 'Abrir despensa', href: '/pantry' };

/** Duração até o reset em pt-BR: "5 h 12 min", "menos de 1 min". Nunca negativa; limitada a 24 h. */
export function untilReset(resetsAt: string, now: Date): string {
  const target = new Date(resetsAt).getTime();
  const diff = Number.isFinite(target) ? target - now.getTime() : 0;
  const totalMin = Math.min(Math.max(Math.floor(diff / 60000), 0), 24 * 60);
  if (totalMin < 1) return 'menos de 1 min';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function quotaNotice(used: number, limit: number, resetsAt: string, now: Date): Notice {
  return {
    tone: 'warn',
    title: 'Limite diário atingido',
    body: `Você usou ${used} de ${limit} gerações de hoje. O limite volta em ${untilReset(resetsAt, now)} (meia-noite, horário de Brasília). Enquanto isso, suas receitas salvas continuam disponíveis.`,
    action: { kind: 'showSaved', label: 'Ver receitas salvas' },
  };
}

const MODE_TEXT: Record<GenerationModeId, string> = {
  normal: '',
  mealprep: 'A IA não conseguiu montar marmitas que fiquem prontas em até 1 hora com o que você tem. Tente menos potes ou ative o Modo Quase.',
  macro: 'Nenhuma receita chegou perto o bastante desses números com o que você tem. Ajuste os valores ou ative o Modo Quase.',
  quick: 'Não deu para fazer algo em 15 minutos com até 4 ingredientes. Tente outra refeição ou ative o Modo Quase.',
  expiring: 'A IA não conseguiu usar os itens que vencem logo nas suas restrições. Tente ativar o Modo Quase.',
};

function noRecipes(ctx: NoticeContext): Notice {
  const title = 'Nenhuma receita passou';
  let body: string;
  if (ctx.mode && ctx.mode !== 'normal') {
    body = MODE_TEXT[ctx.mode];
  } else if (ctx.craving) {
    body = ctx.almostMode
      ? `Não deu para fazer ${ctx.craving} com o que você tem, nem faltando só um item. Tente outro desejo ou cadastre mais itens.`
      : `Não deu para fazer ${ctx.craving} só com o que você tem. Ative o Modo Quase para a IA sugerir o que comprar.`;
  } else {
    body = 'A IA não encontrou receitas que sirvam com o que você tem e com suas restrições. Tente outra refeição ou cadastre mais itens.';
  }
  const notice: Notice = { tone: 'warn', title, body };
  if (ctx.almostMode === false) notice.action = { kind: 'enableAlmostMode', label: 'Ativar Modo Quase' };
  return notice;
}

const GENERIC: Record<NoticeSource, { title: string; body: string }> = {
  generate: { title: 'Não foi possível gerar receitas', body: 'Algo deu errado ao gerar as receitas. Tente novamente.' },
  substitute: { title: 'Não foi possível sugerir trocas', body: 'Algo deu errado ao buscar substitutos. Tente novamente.' },
  consume: { title: 'Não foi possível registrar o preparo', body: 'Algo deu errado ao dar baixa nos ingredientes. Tente novamente.' },
  shopping: { title: 'Não foi possível atualizar a lista', body: 'Algo deu errado ao atualizar a lista de compras. Tente novamente.' },
  rating: { title: 'Não foi possível salvar a avaliação', body: 'Algo deu errado ao salvar sua avaliação. Tente novamente.' },
  nfce: { title: 'Não foi possível importar a nota', body: 'Algo deu errado ao importar a nota fiscal. Tente novamente.' },
};

export function noticeFor(source: NoticeSource, code: string, ctx: NoticeContext = {}, now: Date = new Date()): Notice {
  switch (code) {
    case 'quota_exceeded': {
      if (ctx.resetsAt) return quotaNotice(ctx.used ?? ctx.limit ?? 0, ctx.limit ?? ctx.used ?? 0, ctx.resetsAt, now);
      return {
        tone: 'warn',
        title: 'Limite diário atingido',
        body: 'Você atingiu o limite diário de gerações com IA. Ele volta amanhã. Enquanto isso, suas receitas salvas continuam disponíveis.',
        action: { kind: 'showSaved', label: 'Ver receitas salvas' },
      };
    }
    case 'cooldown': {
      const s = ctx.retryAfterS;
      return {
        tone: 'warn',
        title: 'Calma, chef',
        body:
          s && s > 0
            ? `Calma, a IA ainda está descansando. Espere ${Math.ceil(s)} s e tente de novo.`
            : 'Calma, a IA ainda está descansando. Espere alguns segundos e tente de novo.',
        action: RETRY,
      };
    }
    case 'quota_unavailable':
      return { tone: 'error', title: 'Não foi possível checar seu limite', body: 'Não conseguimos verificar seu limite diário agora. Tente novamente em instantes.', action: RETRY };
    case 'llm_unavailable':
      return { tone: 'error', title: 'IA indisponível', body: 'A IA está indisponível no momento. Tente novamente em instantes.', action: RETRY };
    case 'invalid_llm_output':
      return { tone: 'error', title: 'A IA se confundiu', body: 'A IA retornou uma resposta inválida. Tente novamente.', action: RETRY };
    case 'unauthorized':
      return { tone: 'error', title: 'Sessão expirada', body: 'Sua sessão expirou. Entre novamente.', action: { kind: 'signOut', label: 'Entrar novamente' } };
    case 'network':
      return { tone: 'error', title: 'Sem conexão', body: 'Não foi possível falar com o servidor. Verifique sua internet e tente de novo.', action: RETRY };
    case 'not_found':
    case 'recipe_not_found':
      return { tone: 'error', title: 'Receita não encontrada', body: 'Não encontramos essa receita. Ela pode ter sido removida.' };
    case 'insufficient_stock':
      return {
        tone: 'error',
        title: 'Estoque insuficiente',
        body: ctx.item
          ? `Você não tem ${ctx.item} suficiente na despensa para fazer esta receita.`
          : 'Você não tem estoque suficiente na despensa para fazer esta receita.',
        action: OPEN_PANTRY,
      };
    case 'already_cooked':
      return { tone: 'warn', title: 'Receita já feita', body: 'Você já deu baixa nos ingredientes desta receita.' };
    case 'empty_pantry':
      return {
        tone: 'warn',
        title: 'Despensa vazia',
        body: 'Cadastre alguns itens na despensa para a IA ter com o que cozinhar.',
        action: { kind: 'navigate', label: 'Cadastrar itens', href: '/pantry', params: { add: '1' } },
      };
    case 'no_expiring':
      return {
        tone: 'warn',
        title: 'Nada vencendo',
        body: 'Nada vence nos próximos 3 dias. Cadastre a validade dos itens na Despensa para usar o Vence Logo.',
        action: OPEN_PANTRY,
      };
    case 'insufficient_portion_stock':
      return {
        tone: 'warn',
        title: 'Estoque curto para uma porção real',
        body: 'Sua despensa não tem o suficiente de algum ingrediente para uma porção de verdade. Compre mais ou ative o Modo Quase para a IA sugerir o que falta.',
        action: { kind: 'enableAlmostMode', label: 'Ativar Modo Quase' },
      };
    case 'no_recipes':
      return noRecipes(ctx);
    case 'invalid_qr':
      return { tone: 'warn', title: 'QR inválido', body: 'Esse QR Code não parece ser de uma nota fiscal (NFC-e). Aponte a câmera para o QR Code da nota.', action: RETRY };
    case 'other_state':
      return { tone: 'warn', title: 'Só Rio de Janeiro por enquanto', body: 'Por enquanto só importamos notas fiscais emitidas no Rio de Janeiro. Você ainda pode adicionar os itens à mão.', action: OPEN_PANTRY };
    case 'sefaz_unavailable':
      return { tone: 'error', title: 'Sefaz indisponível', body: 'O site da Sefaz não respondeu agora. Tente novamente em instantes.', action: RETRY };
    case 'no_items':
      return { tone: 'warn', title: 'Não deu para ler os itens', body: 'Não conseguimos ler os itens dessa nota. Tente de novo ou adicione os itens à mão.', action: RETRY };
    case 'no_candidates':
      return { tone: 'warn', title: 'Nada para trocar', body: 'Não há itens na despensa que sirvam de substituto para este ingrediente.', action: OPEN_PANTRY };
    default: {
      const g = GENERIC[source] ?? GENERIC.generate;
      return { tone: 'error', title: g.title, body: g.body, action: RETRY };
    }
  }
}
