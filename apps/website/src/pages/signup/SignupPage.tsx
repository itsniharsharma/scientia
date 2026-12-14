import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button';
import { Icon } from '../../components/ui/Icon';
import { ROUTES } from '../../routes';
import { BRAND } from '../../config/brand';
import { registerStudent, registerTeacher, warmUpServer } from '../../lib/auth.api';
import { getApiErrorMessage } from '../../lib/api-error';
import { listOrganisations, registerOrganisation } from '../../lib/organisations.api';
import { useAuthStore } from '../../store/auth.store';

// ─── Validation ───────────────────────────────────────────────────────────────

const nameSchema = {
  firstName: z.string().min(1, 'First name is required').max(50),
  lastName: z.string().min(1, 'Last name is required').max(50),
};

const phoneSchema = z
  .string()
  .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');

const usernameSchema = z
  .string()
  .min(3, 'Username must be at least 3 characters')
  .max(30)
  .regex(/^[a-zA-Z0-9_]+$/, 'Only letters, numbers and underscores');

const passwordSchema = z.string().min(8, 'Passkey must be at least 8 characters');

const emailSchema = z.string().trim().email('Enter a valid email address');

const studentSchema = z.object({
  ...nameSchema,
  phone: phoneSchema,
  email: emailSchema,
  username: usernameSchema,
  password: passwordSchema,
});

type StudentFormData = z.infer<typeof studentSchema>;

// Organisation is selected from an existing list only — there is no
// free-text organisation-name field here. The dropdown is populated from
// GET /organisations, and the backend independently verifies the id exists.
const teacherSchema = z.object({
  ...nameSchema,
  phone: phoneSchema,
  email: emailSchema,
  username: usernameSchema,
  password: passwordSchema,
  organisationId: z.string().min(1, 'Select a school'),
});

type TeacherFormData = z.infer<typeof teacherSchema>;

const organisationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'School name must be at least 2 characters')
    .max(100)
    .refine((n) => /[a-zA-Z0-9]/.test(n), 'School name must contain letters or numbers'),
});

type OrganisationFormData = z.infer<typeof organisationSchema>;

type Role = 'STUDENT' | 'TEACHER' | 'ORGANISATION';

// ─── Icon components ──────────────────────────────────────────────────────────

function ArrowLeftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ─── Step 1 — Role Selector ───────────────────────────────────────────────────

function RoleSelector({ onSelect }: { onSelect: (role: Role) => void }) {
  return (
    <div>
      <h1 className="font-display text-[28px] font-extrabold tracking-tight text-ink-900 dark:text-white">
        Create your account
      </h1>
      <p className="mt-2 text-[15px] text-ink-500 dark:text-ink-400">How will you use {BRAND.name}?</p>

      <div className="mt-8 space-y-3">
        <RoleCard
          icon="book"
          title="I’m a student"
          description="Write tests, see your results and review every answer"
          onClick={() => onSelect('STUDENT')}
        />
        <RoleCard
          icon="clipboard"
          title="I’m a teacher"
          description="Create tests, manage batches and follow your students"
          onClick={() => onSelect('TEACHER')}
        />
        <RoleCard
          icon="building"
          title="I’m registering a school"
          description="Add your school or institute so its teachers can join"
          onClick={() => onSelect('ORGANISATION')}
        />
      </div>

      <p className="mt-8 text-sm text-ink-500 dark:text-ink-400">
        Already have an account?{' '}
        <Link to={ROUTES.STUDENT_LOGIN} className="link">Student login</Link>
        {' · '}
        <Link to={ROUTES.TEACHER_LOGIN} className="link">Teacher login</Link>
      </p>
    </div>
  );
}

function RoleCard({
  icon,
  title,
  description,
  onClick,
}: {
  icon: 'book' | 'clipboard' | 'building';
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="group flex w-full items-center gap-4 rounded-xl border border-ink-200 bg-white p-4 text-left transition-colors hover:border-brand-600 hover:bg-brand-50/40 dark:border-ink-700 dark:bg-ink-900 dark:hover:border-brand-500 dark:hover:bg-brand-950/30"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-ink-50 text-ink-700 transition-colors group-hover:bg-brand-700 group-hover:text-white dark:bg-ink-800 dark:text-ink-200">
        <Icon name={icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[15px] font-bold text-ink-900 dark:text-white">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-ink-500 dark:text-ink-400">{description}</span>
      </span>
      <Icon name="chevronRight" size={18} className="shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700 dark:text-ink-600" />
    </button>
  );
}

// ─── Step 2a — Student Registration Form ─────────────────────────────────────

function StudentSignupForm({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StudentFormData>({ resolver: zodResolver(studentSchema) });

  const onSubmit = async (data: StudentFormData) => {
    setServerError(null);
    try {
      const result = await registerStudent({
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        phone: data.phone,
        email: data.email.trim(),
        username: data.username,
        password: data.password,
      });
      setAuth(result.user);
      navigate(ROUTES.STUDENT_DASHBOARD);
    } catch (err: unknown) {
      setServerError(getApiErrorMessage(err, 'Something went wrong. Please try again.'));
    }
  };

  return (
    <div className="">
      {/* Back + header */}
      <div className="mb-7">
        <button
          onClick={onBack}
          className="mb-5 flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900 transition-colors dark:text-ink-400 dark:hover:text-white"
        >
          <ArrowLeftIcon />
          Back
        </button>
        <p className="eyebrow mb-2">Student account</p>
        <h1 className="font-display text-[28px] font-extrabold tracking-tight text-ink-900 dark:text-white">
          Create your account
        </h1>
        <p className="mt-1.5 text-sm text-ink-500 dark:text-ink-400">
          Already have an account?{' '}
          <Link
            to={ROUTES.STUDENT_LOGIN}
            className="font-semibold text-brand-700 hover:text-brand-800 transition-colors dark:text-brand-400 dark:hover:text-brand-300"
          >
            Log in
          </Link>
        </p>
      </div>

      {serverError && (
        <div role="alert" className="notice notice-error mb-5">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        {/* Name row */}
        <div className="grid grid-cols-2 gap-3">
          <FormField label="First Name" error={errors.firstName?.message}>
            <input
              {...register('firstName')}
              type="text"
              placeholder="Rohan"
              autoComplete="given-name"
              autoFocus
              className={inputClass(!!errors.firstName)}
            />
          </FormField>
          <FormField label="Last Name" error={errors.lastName?.message}>
            <input
              {...register('lastName')}
              type="text"
              placeholder="Sharma"
              autoComplete="family-name"
              className={inputClass(!!errors.lastName)}
            />
          </FormField>
        </div>

        <FormField label="Phone Number" error={errors.phone?.message}>
          <input
            {...register('phone')}
            type="tel"
            placeholder="9876543210"
            autoComplete="tel"
            inputMode="numeric"
            className={inputClass(!!errors.phone)}
          />
        </FormField>

        <FormField label="Email" error={errors.email?.message}>
          <input
            {...register('email')}
            type="email"
            placeholder="rohan@example.com"
            autoComplete="email"
            className={inputClass(!!errors.email)}
          />
        </FormField>

        <FormField
          label="Username"
          hint={`This is your unique ID on ${BRAND.name}`}
          error={errors.username?.message}
        >
          <input
            {...register('username')}
            type="text"
            placeholder="rohan_s"
            autoComplete="username"
            className={inputClass(!!errors.username)}
          />
        </FormField>

        <FormField
          label="Passkey"
          hint="At least 8 characters"
          error={errors.password?.message}
        >
          <input
            {...register('password')}
            type="password"
            placeholder="••••••••"
            autoComplete="new-password"
            className={inputClass(!!errors.password)}
          />
        </FormField>

        <Button type="submit" size="lg" loading={isSubmitting} className="w-full mt-2">
          Create Account →
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-ink-400 dark:text-ink-500">
        By signing up you agree to our Terms of Service and Privacy Policy.
      </p>
    </div>
  );
}

// ─── Step 2b — Teacher Signup Form ────────────────────────────────────────────

function TeacherSignupForm({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [serverError, setServerError] = useState<string | null>(null);

  const { data: organisations = [], isLoading: loadingOrgs } = useQuery({
    queryKey: ['organisations'],
    queryFn: listOrganisations,
  });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TeacherFormData>({ resolver: zodResolver(teacherSchema) });

  // The server builds the login ID as <handle>@<school slug>; mirror it here
  // so the teacher sees exactly what they will log in with.
  const selectedSchool = organisations.find((o) => o.id === watch('organisationId'));
  const handle = (watch('username') ?? '').trim().toLowerCase();
  const loginIdPreview = selectedSchool && handle ? `${handle}@${selectedSchool.slug}` : null;

  const onSubmit = async (data: TeacherFormData) => {
    setServerError(null);
    try {
      const result = await registerTeacher({
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        phone: data.phone,
        email: data.email.trim(),
        username: data.username,
        password: data.password,
        organisationId: data.organisationId,
      });
      setAuth(result.user);
      navigate(ROUTES.TEACHER_TESTS);
    } catch (err: unknown) {
      setServerError(getApiErrorMessage(err, 'Something went wrong. Please try again.'));
    }
  };

  return (
    <div className="">
      <div className="mb-7">
        <button
          onClick={onBack}
          className="mb-5 flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900 transition-colors dark:text-ink-400 dark:hover:text-white"
        >
          <ArrowLeftIcon />
          Back
        </button>
        <p className="eyebrow mb-2">Teacher account</p>
        <h1 className="font-display text-[28px] font-extrabold tracking-tight text-ink-900 dark:text-white">
          Create your account
        </h1>
        <p className="mt-1.5 text-sm text-ink-500 dark:text-ink-400">
          Already have an account?{' '}
          <Link
            to={ROUTES.TEACHER_LOGIN}
            className="font-semibold text-brand-700 hover:text-brand-800 transition-colors dark:text-brand-400 dark:hover:text-brand-300"
          >
            Log in
          </Link>
        </p>
      </div>

      {serverError && (
        <div role="alert" className="notice notice-error mb-5">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <FormField label="First Name" error={errors.firstName?.message}>
            <input
              {...register('firstName')}
              type="text"
              placeholder="Priya"
              autoComplete="given-name"
              autoFocus
              className={inputClass(!!errors.firstName)}
            />
          </FormField>
          <FormField label="Last Name" error={errors.lastName?.message}>
            <input
              {...register('lastName')}
              type="text"
              placeholder="Rao"
              autoComplete="family-name"
              className={inputClass(!!errors.lastName)}
            />
          </FormField>
        </div>

        <FormField label="Phone Number" error={errors.phone?.message}>
          <input
            {...register('phone')}
            type="tel"
            placeholder="9876543210"
            autoComplete="tel"
            inputMode="numeric"
            className={inputClass(!!errors.phone)}
          />
        </FormField>

        <FormField label="Email" error={errors.email?.message}>
          <input
            {...register('email')}
            type="email"
            placeholder="priya@institute.com"
            autoComplete="email"
            className={inputClass(!!errors.email)}
          />
        </FormField>

        <FormField label="School" error={errors.organisationId?.message}>
          <select
            {...register('organisationId')}
            disabled={loadingOrgs}
            defaultValue=""
            className={inputClass(!!errors.organisationId)}
          >
            <option value="" disabled>
              {loadingOrgs ? 'Loading schools…' : 'Select school'}
            </option>
            {organisations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
          {!loadingOrgs && organisations.length === 0 && (
            <p className="mt-1 text-xs text-ink-400 dark:text-ink-500">
              No schools exist yet.{' '}
              <button
                type="button"
                onClick={onBack}
                className="font-medium text-brand-700 hover:underline dark:text-brand-400"
              >
                Register one first
              </button>
              .
            </p>
          )}
        </FormField>

        <FormField
          label="Username"
          hint={loginIdPreview ? `You'll log in as ${loginIdPreview}` : 'Select your school first'}
          error={errors.username?.message}
        >
          <div className="flex">
            <input
              {...register('username')}
              type="text"
              placeholder="priya_rao"
              autoComplete="username"
              className={`${inputClass(!!errors.username)} min-w-0 rounded-r-none`}
            />
            <span className="flex max-w-[55%] shrink-0 items-center truncate rounded-r-lg border border-l-0 border-ink-200 bg-ink-50 px-3 text-sm font-medium text-ink-500 dark:border-ink-700 dark:bg-ink-800 dark:text-ink-400">
              @{selectedSchool?.slug ?? 'school'}
            </span>
          </div>
        </FormField>

        <FormField
          label="Passkey"
          hint="At least 8 characters"
          error={errors.password?.message}
        >
          <input
            {...register('password')}
            type="password"
            placeholder="••••••••"
            autoComplete="new-password"
            className={inputClass(!!errors.password)}
          />
        </FormField>

        <Button type="submit" size="lg" loading={isSubmitting} className="w-full mt-2">
          Create Account →
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-ink-400 dark:text-ink-500">
        By signing up you agree to our Terms of Service and Privacy Policy.
      </p>
    </div>
  );
}

// ─── Step 2c — Organisation Signup Form ──────────────────────────────────────

function OrganisationSignupForm({ onBack }: { onBack: () => void }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ name: string; slug: string } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OrganisationFormData>({ resolver: zodResolver(organisationSchema) });

  const onSubmit = async (data: OrganisationFormData) => {
    setServerError(null);
    try {
      const org = await registerOrganisation(data.name.trim());
      setCreated({ name: org.name, slug: org.slug });
    } catch (err: unknown) {
      setServerError(getApiErrorMessage(err, 'Something went wrong. Please try again.'));
    }
  };

  if (created) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-400">
          <Icon name="checkCircle" size={24} />
        </div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink-900 dark:text-white">{created.name} is registered</h1>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">
          Teachers can now select {created.name} from the school dropdown when they sign up.
          Their usernames will end in <span className="font-semibold">@{created.slug}</span>.
        </p>
        <Link
          to={ROUTES.TEACHER_LOGIN}
          className="btn btn-primary btn-lg mt-7 w-full"
        >
          Continue to Teacher Signup
        </Link>
      </div>
    );
  }

  return (
    <div className="">
      <div className="mb-7">
        <button
          onClick={onBack}
          className="mb-5 flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900 transition-colors dark:text-ink-400 dark:hover:text-white"
        >
          <ArrowLeftIcon />
          Back
        </button>
        <p className="eyebrow mb-2">New school</p>
        <h1 className="font-display text-[28px] font-extrabold tracking-tight text-ink-900 dark:text-white">
          Register your school
        </h1>
        <p className="mt-1.5 text-sm text-ink-500 dark:text-ink-400">
          Once registered, your teachers can select it during their own signup.
        </p>
      </div>

      {serverError && (
        <div role="alert" className="notice notice-error mb-5">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <FormField label="School Name" error={errors.name?.message}>
          <input
            {...register('name')}
            type="text"
            placeholder="Delhi Public School"
            autoFocus
            className={inputClass(!!errors.name)}
          />
        </FormField>

        <Button type="submit" size="lg" loading={isSubmitting} className="w-full mt-2">
          Register school
        </Button>
      </form>
    </div>
  );
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

function FormField({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-[13px] font-semibold text-ink-700 dark:text-ink-200">{label}</label>
        {hint && !error && (
          <span className="text-xs text-ink-400 dark:text-ink-500">{hint}</span>
        )}
      </div>
      {children}
      {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

function inputClass(hasError: boolean) {
  return hasError ? 'input input-error' : 'input';
}

// ─── Root ─────────────────────────────────────────────────────────────────────

export function SignupPage() {
  const [role, setRole] = useState<Role | null>(null);

  // Start waking the backend while the user picks a role and fills the form.
  useEffect(() => {
    warmUpServer();
  }, []);

  if (role === 'STUDENT') {
    return <StudentSignupForm onBack={() => setRole(null)} />;
  }
  if (role === 'TEACHER') {
    return <TeacherSignupForm onBack={() => setRole(null)} />;
  }
  if (role === 'ORGANISATION') {
    return <OrganisationSignupForm onBack={() => setRole(null)} />;
  }
  return <RoleSelector onSelect={setRole} />;
}
