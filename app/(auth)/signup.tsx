import { AuthForm } from '../../src/components/AuthForm';
import { signUp } from '../../src/services/auth';

export default function Signup() {
  return (
    <AuthForm
      heading="Crie sua conta."
      subtitle="Cadastre o que tem em casa e receba receitas fitness calculadas para os seus macros."
      submitLabel="Criar conta"
      busyLabel="Criando conta…"
      onSubmit={signUp}
      altText="Já tem conta?"
      altHref="/login"
      altLabel="Entrar"
      confirmPassword
    />
  );
}
