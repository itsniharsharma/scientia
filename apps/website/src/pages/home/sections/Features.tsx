import type { ReactNode } from 'react';
import { Container } from '../../../components/Container';
import { BuilderMock, RankingMock, ReliabilityMock } from './ProductMocks';
import { Note } from './Hand';

function Row({
  title,
  body,
  visual,
  note,
  flip = false,
}: {
  title: string;
  body: string;
  visual: ReactNode;
  note?: string;
  flip?: boolean;
}) {
  return (
    <div className="grid items-center gap-7 sm:gap-10 lg:grid-cols-[0.85fr_1fr] lg:gap-20">
      <div className={`min-w-0 ${flip ? 'lg:order-2' : ''}`}>
        <h3 className="font-display text-[26px] font-extrabold leading-tight tracking-tight text-ink-950 sm:text-[36px] dark:text-white">
          {title}
        </h3>
        <p className="mt-3 max-w-md text-base sm:mt-4 sm:text-[17px] leading-relaxed text-ink-600 dark:text-ink-300">{body}</p>
        {note && <Note className="mt-8 hidden lg:flex">{note}</Note>}
      </div>
      <div className={`min-w-0 ${flip ? 'lg:order-1' : ''}`}>{visual}</div>
    </div>
  );
}

export function Features() {
  return (
    <section className="bg-white py-14 sm:py-28 dark:bg-ink-950">
      <Container>
        <div className="space-y-16 sm:space-y-32">
          <Row
            title="A fair paper in minutes."
            body="Pick chapters and Schoolhunt draws a balanced paper from the question bank. Or upload your own, diagrams and all."
            visual={<BuilderMock />}
          />
          <Row
            flip
            title="Holds up on a bad network."
            body="Answers save as students go. If the signal drops, they wait on the phone and send themselves when it’s back."
            note="no answer lost"
            visual={<ReliabilityMock />}
          />
          <Row
            title="Marked before you’re back in the staff room."
            body="Every paper is scored and ranked automatically. Answers stay hidden until everyone has finished."
            visual={<RankingMock />}
          />
        </div>
      </Container>
    </section>
  );
}
