import {
  Alert,
  Anchor,
  Button,
  Center,
  Paper,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { ApiError, validationDetails } from '../../api/http';
import { useLogin, useRegister } from './useAuth';

function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
}) {
  return (
    <Center mih="100vh" p="md" bg="var(--mantine-color-body)">
      <Paper withBorder shadow="sm" radius="md" p="xl" w="100%" maw={420}>
        <Stack gap="lg">
          <div>
            <Text size="sm" fw={600} c="indigo">
              Dynamic Form Engine
            </Text>
            <Title order={2}>{title}</Title>
            <Text size="sm" c="dimmed" mt={4}>
              {subtitle}
            </Text>
          </div>
          {children}
        </Stack>
      </Paper>
    </Center>
  );
}

// After a successful sign-in the current user is set, and RedirectIfSignedIn
// (around these pages) moves the user on to the page they asked for.

export function LoginPage() {
  const login = useLogin();
  const { register, handleSubmit, formState } = useForm({
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await login.mutateAsync(values);
    } catch {
      // Shown below from login.error.
    }
  });

  return (
    <AuthCard
      title="Sign in"
      subtitle={
        <>
          New here?{' '}
          <Anchor component={Link} to="/register" size="sm">
            Create an account
          </Anchor>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          {login.error && (
            <Alert color="red" variant="light" icon={<IconAlertCircle />}>
              {login.error instanceof ApiError
                ? login.error.message
                : 'Could not sign in. Try again.'}
            </Alert>
          )}
          <TextInput
            label="Email"
            type="email"
            autoComplete="email"
            required
            error={formState.errors.email?.message}
            {...register('email', { required: 'Enter your email' })}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            required
            error={formState.errors.password?.message}
            {...register('password', { required: 'Enter your password' })}
          />
          <Button type="submit" loading={login.isPending} fullWidth>
            Sign in
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}

export function RegisterPage() {
  const signUp = useRegister();
  const { register, handleSubmit, formState, setError } = useForm({
    defaultValues: { name: '', email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await signUp.mutateAsync(values);
    } catch (err) {
      for (const [path, message] of Object.entries(validationDetails(err))) {
        if (path === 'name' || path === 'email' || path === 'password') {
          setError(path, { message });
        }
      }
    }
  });

  const generalError =
    signUp.error && !(signUp.error instanceof ApiError && signUp.error.code === 'VALIDATION_ERROR')
      ? signUp.error instanceof ApiError
        ? signUp.error.message
        : 'Could not create the account. Try again.'
      : null;

  return (
    <AuthCard
      title="Create an account"
      subtitle={
        <>
          Already have one?{' '}
          <Anchor component={Link} to="/login" size="sm">
            Sign in
          </Anchor>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          {generalError && (
            <Alert color="red" variant="light" icon={<IconAlertCircle />}>
              {generalError}
            </Alert>
          )}
          <TextInput
            label="Full name"
            autoComplete="name"
            required
            error={formState.errors.name?.message}
            {...register('name', { required: 'Enter your name' })}
          />
          <TextInput
            label="Email"
            type="email"
            autoComplete="email"
            required
            error={formState.errors.email?.message}
            {...register('email', { required: 'Enter your email' })}
          />
          <PasswordInput
            label="Password"
            description="At least 8 characters"
            autoComplete="new-password"
            required
            error={formState.errors.password?.message}
            {...register('password', {
              required: 'Choose a password',
              minLength: { value: 8, message: 'Use at least 8 characters' },
            })}
          />
          <Button type="submit" loading={signUp.isPending} fullWidth>
            Create account
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}
