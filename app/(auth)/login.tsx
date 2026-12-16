import { AuthForm } from '../../src/components/AuthForm';
import { signIn } from '../../src/services/auth';

export default function Login() {
  return (
    <AuthForm
      title="Entrar"
      submitLabel="Entrar"
      onSubmit={signIn}
      altText="Não tem conta?"
      altHref="/signup"
      altLabel="Cadastre-se"
    />
  );
}
