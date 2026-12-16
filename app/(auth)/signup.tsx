import { AuthForm } from '../../src/components/AuthForm';
import { signUp } from '../../src/services/auth';

export default function Signup() {
  return (
    <AuthForm
      title="Criar conta"
      submitLabel="Cadastrar"
      onSubmit={signUp}
      altText="Já tem conta?"
      altHref="/login"
      altLabel="Entrar"
      confirmPassword
    />
  );
}
