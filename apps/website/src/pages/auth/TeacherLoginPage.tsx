import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button';
import { ROUTES } from '../../routes';
import { loginTeacher, warmUpServer } from '../../lib/auth.api';
import { getApiErrorMessage } from '../../lib/api-error';
import { useSlowFlag } from '../../lib/use-slow-flag';
import { useAuthStore } from '../../store/auth.store';

const schema = z.object({
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

type FormData = z.infer<typeof schema>;

export function TeacherLoginPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const isSlow = useSlowFlag(isSubmitting);

  // Start waking the backend while the user is still typing.
  useEffect(() => {
    warmUpServer();
  }, []);

  const onSubmit = async (data: FormData) => {
    setServerError(null);
    try {
      const result = await loginTeacher(data);
      setAuth(result.user);
      navigate(ROUTES.TEACHER_TESTS);
    } catch (err: unknown) {
      // Only the server can say the credentials are wrong — a timeout or proxy
      // error during a backend cold start must not be shown as one.
      setServerError(getApiErrorMessage(err, 'Something went wrong. Please try again.'));
    }
  };

  return (
    <div className="">
      <div className="mb-8">
        <div className="mb-8 grid grid-cols-2 rounded-lg bg-ink-100 p-1 text-sm font-semibold dark:bg-ink-900">
          <Link to={ROUTES.STUDENT_LOGIN} className={`rounded-md py-2 text-center transition-colors ${'text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white'}`}>
            Student
          </Link>
          <Link to={ROUTES.TEACHER_LOGIN} className={`rounded-md py-2 text-center transition-colors ${'bg-white text-ink-900 shadow-card dark:bg-ink-700 dark:text-white'}`}>
            Teacher
          </Link>
        </div>
        <h1 className="font-display text-[28px] font-extrabold tracking-tight text-ink-900 dark:text-white">Welcome back</h1>
        <p className="mt-2 text-[15px] text-ink-500 dark:text-ink-400">
          Sign in with your school login, like priya@yourschool.
        </p>
      </div>

      {serverError && (
        <div role="alert" className="notice notice-error mb-5">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
        <FormField label="Username" error={errors.username?.message}>
          <input
            {...register('username')}
            type="text"
            placeholder="name@school"
            autoComplete="username"
            className={inputClass(!!errors.username)}
          />
        </FormField>

        <FormField
          label={
            <div className="flex items-center justify-between">
              <span>Password</span>
              <span className="text-xs font-medium text-ink-400 dark:text-ink-500">Forgot it? Ask your school admin</span>
            </div>
          }
          error={errors.password?.message}
        >
          <input
            {...register('password')}
            type="password"
            placeholder="••••••••"
            autoComplete="current-password"
            className={inputClass(!!errors.password)}
          />
        </FormField>

        <Button type="submit" size="lg" loading={isSubmitting} className="w-full mt-1">
          Sign in
        </Button>

        {isSlow && (
          <p role="status" className="text-center text-xs text-ink-500 dark:text-ink-400">
            Waking up the server — the first sign-in after a quiet period can take up to a minute.
          </p>
        )}
      </form>

      <p className="mt-8 text-sm text-ink-500 dark:text-ink-400">
        New teacher? <Link to={ROUTES.SIGNUP} className="link">Create your account</Link>
      </p>
    </div>
  );
}

function FormField({
  label,
  error,
  children,
}: {
  label: React.ReactNode;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[13px] font-semibold text-ink-700 dark:text-ink-200">{label}</label>
      {children}
      {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

function inputClass(hasError: boolean) {
  return hasError ? 'input input-error' : 'input';
}
