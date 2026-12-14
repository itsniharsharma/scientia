import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import { Container } from '../../components/Container';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../routes';
import { Icon } from '../../components/ui/Icon';
import { Button } from '../../components/Button';
import { BRAND } from '../../config/brand';

const schema = z.object({
  name: z.string().min(2, 'Please enter your full name'),
  email: z.string().email('Please enter a valid email address'),
  subject: z.string().min(4, 'Please enter a subject'),
  message: z.string().min(20, 'Message must be at least 20 characters'),
});

type FormData = z.infer<typeof schema>;

// Only channels Schoolhunt actually has are listed — set them in config/brand.ts.
const contactInfo = [
  BRAND.contact.email && {
    label: 'Email',
    value: BRAND.contact.email,
    href: `mailto:${BRAND.contact.email}`,
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 4h14a1 1 0 011 1v10a1 1 0 01-1 1H3a1 1 0 01-1-1V5a1 1 0 011-1z" />
        <path d="M2 5l8 6 8-6" />
      </svg>
    ),
  },
  BRAND.contact.phone && {
    label: 'Phone',
    value: BRAND.contact.phone,
    href: `tel:${BRAND.contact.phone.replace(/\s/g, '')}`,
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 5a2 2 0 012-2h2.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V15a2 2 0 01-2 2h-1C7.82 17 3 12.18 3 6V5z" />
      </svg>
    ),
  },
].filter((c): c is Exclude<typeof c, null | ''> => Boolean(c));

export function ContactPage() {
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (_data: FormData) => {
    await new Promise((r) => setTimeout(r, 800));
    setSubmitted(true);
  };

  return (
    <section className="py-14 sm:py-20 lg:py-24">
      <Container>
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
          <div>
            <p className="eyebrow text-brand-700 dark:text-brand-400">Contact</p>
            <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-ink-950 sm:text-5xl dark:text-white">
              Talk to us
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-600 dark:text-ink-300">
              Questions about {BRAND.name}, or want help bringing your institute on board? Send us a note.
            </p>

            <dl className="mt-10 divide-y divide-ink-100 border-y border-ink-100 dark:divide-ink-800 dark:border-ink-800">
              <HelpRow
                title="Running a school or coaching institute?"
                body="Register in a couple of minutes and add your teachers."
                to={ROUTES.SIGNUP}
                cta="Register"
              />
              <HelpRow
                title="Student who can’t sign in?"
                body="Your teacher or school admin can reset your password."
                to={ROUTES.STUDENT_LOGIN}
                cta="Student login"
              />
              <HelpRow
                title="Looking for your institute?"
                body="See every school and institute that runs tests here."
                to={ROUTES.INSTITUTES}
                cta="Institutes"
              />
            </dl>

            {contactInfo.length > 0 && (
              <ul className="mt-8 flex flex-col gap-4">
                {contactInfo.map((item) => (
                  <li key={item.label} className="flex items-center gap-3 text-sm">
                    <span className="text-ink-400">{item.icon}</span>
                    <a href={item.href} className="font-medium text-ink-800 hover:text-brand-700 dark:text-ink-200 dark:hover:text-brand-400">
                      {item.value}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-6 shadow-lift sm:p-8">
            {submitted ? (
              <div className="py-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400">
                  <Icon name="check" size={22} />
                </div>
                <h2 className="section-title mt-4">Message sent</h2>
                <p className="mt-2 text-sm text-ink-600 dark:text-ink-300">
                  We'll get back to you within one business day.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
                <div>
                  <h2 className="section-title">Send a message</h2>
                  <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">All fields are required.</p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField label="Full name" error={errors.name?.message}>
                    <input {...register('name')} type="text" placeholder="Ayesha Sharma" className={inputClass(!!errors.name)} />
                  </FormField>
                  <FormField label="Email" error={errors.email?.message}>
                    <input {...register('email')} type="email" placeholder="you@example.com" className={inputClass(!!errors.email)} />
                  </FormField>
                </div>
                <FormField label="Subject" error={errors.subject?.message}>
                  <input {...register('subject')} type="text" placeholder="Registering my institute" className={inputClass(!!errors.subject)} />
                </FormField>
                <FormField label="Message" error={errors.message?.message}>
                  <textarea
                    {...register('message')}
                    rows={5}
                    placeholder="Tell us what you’d like to know…"
                    className={inputClass(!!errors.message) + ' resize-none'}
                  />
                </FormField>
                <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
                  Send message
                </Button>
              </form>
            )}
          </div>
        </div>
      </Container>
    </section>
  );
}

function HelpRow({ title, body, to, cta }: { title: string; body: string; to: string; cta: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-5">
      <div>
        <dt className="font-display text-[15px] font-bold text-ink-900 dark:text-white">{title}</dt>
        <dd className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{body}</dd>
      </div>
      <Link to={to} className="btn btn-secondary btn-sm shrink-0">
        {cta}
      </Link>
    </div>
  );
}

function FormField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="label">{label}</label>
      {children}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

function inputClass(hasError: boolean) {
  return hasError ? 'input input-error' : 'input';
}
