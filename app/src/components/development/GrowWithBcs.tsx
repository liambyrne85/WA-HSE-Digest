import { ClipboardList, ExternalLink, FileText, Map, Megaphone } from 'lucide-react';
import type { ReactNode } from 'react';
import { SP_LINKS, spTarget } from '../../lib/sharepoint';

function SpLink({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <li>
      <a href={href} target={spTarget()} rel="noopener noreferrer"
        className="flex min-h-[48px] items-center gap-3 border-b border-steel-200 text-sm font-semibold text-steel-900 hover:underline">
        <span className="text-steel-600">{icon}</span>
        <span className="flex-1">{children}</span>
        <ExternalLink className="h-4 w-4 shrink-0 text-steel-400" aria-hidden />
      </a>
    </li>
  );
}

/** Links to the Leadership pages on the BCS intranet: the pathway, opportunities and the two procedures. */
export function GrowWithBcs() {
  return (
    <section className="border border-steel-200 bg-white p-4 sm:p-5" aria-labelledby="grow-bcs">
      <h2 id="grow-bcs" className="text-lg text-steel-900">Grow with BCS</h2>
      <p className="mt-0.5 text-sm text-steel-600">On the BCS intranet.</p>
      <ul className="mt-2 grid gap-x-6 sm:grid-cols-2">
        <SpLink href={SP_LINKS.leadership} icon={<Map className="h-5 w-5" />}>The BCS Pathway</SpLink>
        <SpLink href={SP_LINKS.opportunities} icon={<Megaphone className="h-5 w-5" />}>Development opportunities</SpLink>
        <SpLink href={SP_LINKS.pathwaysProcedure} icon={<FileText className="h-5 w-5" />}>Leadership and Pathways Procedure</SpLink>
        <SpLink href={SP_LINKS.trainingProcedure} icon={<FileText className="h-5 w-5" />}>Training and Competency Procedure</SpLink>
      </ul>
    </section>
  );
}

/** Licences, VOCs and tickets are requested on the intranet by the person's supervisor, not by the worker. */
export function TrainingRequest({ supervisor }: { supervisor: boolean }) {
  if (!supervisor) {
    return (
      <section className="border-l-4 border-steel-900 bg-white p-4" aria-label="Licences, VOCs and tickets">
        <p className="font-bold text-steel-900">Need a licence, VOC or ticket?</p>
        <p className="mt-1 text-sm text-steel-700">Talk to your supervisor. They put in the training request for you.</p>
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-3 border-l-4 border-steel-900 bg-white p-4 sm:flex-row sm:items-center" aria-label="Training requests">
      <div className="min-w-0 flex-1">
        <p className="font-bold text-steel-900">Request training for your crew</p>
        <p className="mt-1 text-sm text-steel-700">Licences, VOCs, tickets or leadership development. The request goes on the intranet and the Director of Corporate Services approves it.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={SP_LINKS.requestTraining} target={spTarget()} rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 border-2 border-steel-900 bg-steel-900 px-5 text-sm font-bold uppercase tracking-[0.06em] text-white hover:border-steel-700 hover:bg-steel-700">
          <ClipboardList className="h-4 w-4" />Request training
        </a>
        <a href={SP_LINKS.trainingRequests} target={spTarget()} rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 border-2 border-steel-900 bg-white px-5 text-sm font-bold uppercase tracking-[0.06em] text-steel-900 hover:bg-steel-100">
          See requests
        </a>
      </div>
    </section>
  );
}
