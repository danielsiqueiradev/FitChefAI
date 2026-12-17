import { AuthForm } from '../../src/components/AuthForm';
import { signIn } from '../../src/services/auth';

export default function Login() {
  return (
    <AuthForm
      heading="Bem-vindo de volta."
      subtitle="Sua despensa já está esperando. Entre para gerar receitas sob medida para os seus macros."
      submitLabel="Entrar"
      busyLabel="Entrando…"
      onSubmit={signIn}
      altText="Não tem conta?"
      altHref="/signup"
      altLabel="Cadastre-se grátis"
    />
  );
}
