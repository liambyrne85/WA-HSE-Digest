// Linked safety tool form templates: one source for the demo app and the database.
//   node scripts/gen-safety-templates.mjs
// writes app/src/lib/api/safetyTemplates.json and supabase/migrations/20261209000200_safety_templates.sql
//
// Take 5 follows the BCS Take 5 Card (BCS-HS-FRM-002). The Hazard and Incident Reports
// keep every existing question and add the task and the BCS lead on shift (BCS-HS-FRM-005),
// so details carry across when one is raised from another.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OPS = JSON.parse(readFileSync(resolve(ROOT, 'app/src/lib/api/opsTemplates.json'), 'utf8'));

const yn = (id, label, extra = {}) => ({ id, label, type: 'yes_no', required: true, ...extra });
const txt = (id, label, extra = {}) => ({ id, label, type: 'text', required: true, multiline: true, ...extra });
const line = (id, label, extra = {}) => ({ id, label, type: 'text', required: true, ...extra });

const TAKE5 = {
  name: 'Take 5 / Step Back Risk Assessment',
  category: 'risk_assessment',
  marker: 'q-t5-know',
  schema: {
    settings: { requireProject: true, requireSignOff: true, kind: 'take5' },
    sections: [
      { id: 's-t5-who', title: 'Who and where', questions: [
        { id: 'q-t5-when', label: 'Date and time', type: 'datetime', required: true, fieldKey: 'record_date' },
        line('q-t5-area', 'Work area', { helpText: 'Where on site, e.g. east stair tower, level 3.' }),
        txt('q-t5-task', 'Task', { fieldKey: 'task' }),
        line('q-t5-swms', 'SWMS, JHA or lift plan number for this task', { required: false }),
        line('q-t5-sup', 'BCS lead (supervisor) on shift', { fieldKey: 'supervisor' }),
      ] },
      { id: 's-t5-stop', title: 'Step 1: Stop and think', description: 'Answer No or Unsure if you are not sure. You will not be disadvantaged for stopping work.', questions: [
        yn('q-t5-know', 'Do I know exactly what the task is and how to do it?', { critical: true, allowUnsure: true }),
        yn('q-t5-read', 'Have I read and signed the SWMS, JHA or lift plan?', { critical: true, allowUnsure: true }),
        yn('q-t5-ticket', 'Do I hold the licence or ticket for this task (HRW class, VOC)?', { critical: true, allowUnsure: true }),
        yn('q-t5-fit', 'Am I fit for work: rested, well and not affected by alcohol, drugs or medication?', { critical: true, allowUnsure: true }),
        yn('q-t5-permit', 'Do I have the permits this task needs, and are they open?', { critical: true, allowUnsure: true,
          helpText: 'Answer Yes if this task needs no permit.' }),
      ] },
      { id: 's-t5-look', title: 'Step 2: Look around', description: 'Walk the area. Look up, down and around. What has changed since the pre-start?', questions: [
        txt('q-t5-see', 'What I see: hazards, other trades, weather, access, ground'),
      ] },
      { id: 's-t5-cr', title: 'Step 3: Check the critical risks', description: 'Tap each critical risk in this task. Check its controls are in place before you start. The control IDs are in the SWMS.', questions: [
        { id: 'q-t5-cr', label: 'Critical risks in this task', type: 'critical_risks', required: false, critical: true, lookupKey: 'critical_risks' },
      ] },
      { id: 's-t5-control', title: 'Step 4: Control it', questions: [
        txt('q-t5-control', 'Each hazard, and what I will do about it', { required: false }),
      ] },
      { id: 's-t5-go', title: 'Step 5: Go or stop', description: 'If any answer is No or Unsure, or a critical control is missing: stop. Make the area safe and tell the BCS lead straight away. Start only when the control is in place and the BCS lead has checked it.', questions: [
        yn('q-t5-happened', 'Has anything already happened on this task: an injury, damage or a near miss?', { fieldKey: 'already_happened' }),
        { id: 'q-t5-decision', label: 'Decision', type: 'dropdown', required: true, fieldKey: 't5_decision',
          options: ['Safe to start', 'Stopped and told the BCS lead'] },
        { id: 'q-t5-sig', label: 'Worker signature', type: 'signature', required: true },
      ] },
    ],
  },
};

function withQuestions(name, marker, edit) {
  const t = OPS.find((x) => x.name === name);
  if (!t?.schema) throw new Error(`${name} not found in opsTemplates.json`);
  const schema = structuredClone(t.schema);
  edit(schema);
  return { name, category: t.category, marker, schema };
}
const insertAfter = (section, afterId, ...qs) => {
  const i = section.questions.findIndex((q) => q.id === afterId);
  if (i < 0) throw new Error(`${afterId} not found`);
  section.questions.splice(i + 1, 0, ...qs);
};

const HAZARD = withQuestions('Hazard Report', 'q-hz-sup', (s) => {
  const main = s.sections.find((x) => x.id === 's-hz');
  insertAfter(main, 'q-hz-loc',
    txt('q-hz-task', 'What were you or the crew doing?', { required: false, fieldKey: 'task' }),
    line('q-hz-sup', 'BCS lead (supervisor) on shift', { required: false, fieldKey: 'supervisor' }));
  const rating = s.sections.find((x) => x.id === 's-hz-risk').questions.find((q) => q.id === 'q-hz-rating');
  rating.helpText = 'Likelihood × consequence: 1–4 Low, 5–9 Medium, 10–16 High, 20–25 Extreme. Filled in for you when you pick both.';
  const control = s.sections.find((x) => x.id === 's-hz-control');
  control.questions.push(yn('q-hz-harm', 'Has this already hurt someone, damaged something or nearly done so?', {
    required: false, fieldKey: 'harm_happened', helpText: 'If yes, report it as an incident instead.' }));
});

const INCIDENT = withQuestions('Incident Report', 'q-inc-sup', (s) => {
  const what = s.sections.find((x) => x.id === 's-what');
  insertAfter(what, 'q-loc',
    txt('q-task-at', 'What were you or the crew doing at the time?', { required: false, fieldKey: 'task' }),
    line('q-inc-sup', 'BCS lead (supervisor) on shift', { required: false, fieldKey: 'supervisor' }));
});

const TEMPLATES = [TAKE5, HAZARD, INCIDENT];
writeFileSync(resolve(ROOT, 'app/src/lib/api/safetyTemplates.json'), JSON.stringify(TEMPLATES, null, 2) + '\n');

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sql = `-- Linked safety tool form templates (generated by scripts/gen-safety-templates.mjs; edit that file, not this one).
-- Each existing template gets a new published version, so records already filled in keep the
-- version they were made with. Template names are not changed. A template an Admin has removed
-- is left alone.
create or replace function pg_temp.safety_publish(p_name text, p_category public.template_category, p_marker text, p_schema jsonb)
returns void language plpgsql as $f$
declare
  t   public.form_templates%rowtype;
  cur jsonb;
  v_id uuid;
begin
  select * into t from public.form_templates where name = p_name and category = p_category limit 1;
  if t.id is null then
    return;
  end if;
  select schema into cur from public.form_template_versions where id = t.current_version_id;
  if position(p_marker in coalesce(cur::text, '')) > 0 then
    return; -- already up to date
  end if;
  insert into public.form_template_versions (template_id, version, name, category, schema, change_note)
  values (t.id, t.current_version + 1, t.name, p_category, p_schema, 'Linked safety tool')
  returning id into v_id;
  update public.form_templates
     set draft_schema = p_schema, current_version = t.current_version + 1, current_version_id = v_id, has_unpublished_changes = false
   where id = t.id;
end $f$;

${TEMPLATES.map((t) => `select pg_temp.safety_publish(${q(t.name)}, ${q(t.category)}, ${q(t.marker)},\n  ${q(JSON.stringify(t.schema))}::jsonb);`).join('\n')}
`;
writeFileSync(resolve(ROOT, 'supabase/migrations/20261209000200_safety_templates.sql'), sql);
console.log('wrote safetyTemplates.json and 20261209000200_safety_templates.sql');
