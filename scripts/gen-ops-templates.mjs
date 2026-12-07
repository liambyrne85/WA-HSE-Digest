// Ops platform form templates: one source for the demo app and the database.
//   node scripts/gen-ops-templates.mjs
// writes app/src/lib/api/opsTemplates.json and supabase/migrations/20261203000100_ops_templates.sql
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const pf = (id, label, extra = {}) => ({ id, label, type: 'pass_fail_na', required: true, ...extra });
const yn = (id, label, extra = {}) => ({ id, label, type: 'yes_no', required: true, ...extra });
const txt = (id, label, extra = {}) => ({ id, label, type: 'text', required: true, multiline: true, ...extra });
const sig = (id, label) => ({ id, label, type: 'signature', required: true });
const photo = (id, label, required = false) => ({ id, label, type: 'photo', required });

// The eight BCS critical risks (names and codes word for word from the brand kit) with the
// critical controls a leader verifies in the field.
const CCV = [
  ['BCS-CR-01', 'Falls from Height', 'fh', [
    'Edge protection, handrails or barriers in place where a person could fall 2 m or more',
    'Harness, lanyard and anchor rated and inspected; everyone tied off 100% of the time',
    'Scaffold tagged safe and inspected in the last 30 days',
    'EWP pre-start done and the operator holds the right licence',
    'Penetrations and voids covered, fixed down and marked',
    'Rescue plan in place for anyone working in a harness',
  ]],
  ['BCS-CR-02', 'Temporary Structural Collapse', 'sc', [
    'Scaffold built to its design or drawing and tagged by a competent person',
    'Base plates, sole boards and ground conditions checked',
    'Ties and bracing in place as designed; none removed without approval',
    'Duty and load limits signed at access points and not exceeded',
    'Changes made only by licensed scaffolders and re-inspected before use',
    'Formwork and propping inspected before loading',
  ]],
  ['BCS-CR-03', 'Dropped or Uncontrolled Objects', 'do', [
    'Tools and equipment at height tethered',
    'Toeboards, mesh or kick plates fitted on working platforms',
    'Drop zones below work at height barricaded and signed',
    'Lifting gear inspected, tagged and in date',
    'Lift plan in place and a dogger or rigger directing the lift',
    'Nobody under a suspended load',
  ]],
  ['BCS-CR-04', 'Electricity', 'el', [
    'Portable tools and leads tested, tagged and in date',
    'RCD protection in use and push-button tested today',
    'Overhead and underground services located and marked',
    'Exclusion zones kept from overhead powerlines',
    'Leads off the ground and protected from damage',
    'Only licensed electricians working on electrical installations',
  ]],
  ['BCS-CR-05', 'Vehicles and Mobile Plant', 'vm', [
    'Traffic management plan in place and followed',
    'Plant pre-start done today with no open critical defects',
    'Exclusion zones set up around operating plant',
    'Spotter in place where plant works near people',
    'Operator holds the right licence and VOC for the plant',
    'Seatbelts worn; reversing alarms and beacons working',
  ]],
  ['BCS-CR-06', 'Confined Spaces', 'cs', [
    'Confined space permit issued and displayed at the entry',
    'Atmosphere tested before entry and monitored during the work',
    'Standby person posted at the entry the whole time',
    'Rescue plan and rescue equipment at the entry',
    'Isolations in place for the space',
    'Entrants trained and listed on the permit',
  ]],
  ['BCS-CR-07', 'Heat Illness', 'hi', [
    'Cool drinking water at the work area',
    'Shade and a cool rest area available',
    'Work and rest breaks set for today\'s forecast temperature',
    'Crew checked for signs of heat illness during the shift',
    'New and returning workers acclimatising',
    'Heavy work planned for the cooler parts of the day',
  ]],
  ['BCS-CR-08', 'Isolation and Unexpected Plant Start-up', 'is', [
    'Isolation permit in place and every energy source identified',
    'Personal locks and danger tags fitted by each worker',
    'Isolation proven (try-start or test for dead) before work starts',
    'Stored energy released or restrained',
    'Isolation points marked and recorded on the permit',
    'Locks removed only by their owners at handback',
  ]],
];

const ccvTemplate = ([code, name, k, controls]) => ({
  name: `CCV – ${name}`,
  description: `Critical control verification for ${name} (${code}). Check each control in the field and record any gaps.`,
  category: 'field_leadership',
  marker: `q-ccv-${k}-1`,
  schema: {
    settings: { requireProject: true, requireSignOff: false, kind: 'ccv', criticalRisk: code },
    sections: [
      { id: `s-ccv-${k}-details`, title: 'Verification', questions: [
        { id: 'q-ccv-date', label: 'Date', type: 'date', required: true, fieldKey: 'record_date' },
        { id: 'q-ccv-task', label: 'Task or work area observed', type: 'text', required: true },
        { id: 'q-ccv-crew', label: 'Crew spoken to', type: 'person', multiple: true, required: false },
      ] },
      { id: `s-ccv-${k}-controls`, title: 'Critical controls', description: 'Pass if the control is in place and working. Fail if it is missing or not working.',
        questions: controls.map((c, i) => pf(`q-ccv-${k}-${i + 1}`, c, { critical: true, photoOnFail: true })) },
      { id: `s-ccv-${k}-result`, title: 'Result', questions: [
        { id: 'q-ccv-result', label: 'Result', type: 'dropdown', required: true, fieldKey: 'ccv_result',
          options: ['All controls in place', 'Gaps found – fixed on the spot', 'Gaps found – work stopped'] },
        txt('q-ccv-gaps', 'Gaps found and what was done', { required: false, helpText: 'Raise an action for anything not fixed on the spot.' }),
        sig('q-ccv-sig', 'Leader signature'),
      ] },
    ],
  },
});

const TEMPLATES = [
  {
    name: 'Incident Report',
    replaces: 'Safety Event Report',
    description: 'Report an incident or near miss: what happened, who and what was involved, and what was done straight away.',
    category: 'safety_event',
    marker: 'q-people',
    schema: {
      settings: { requireProject: true, requireSignOff: false, kind: 'incident' },
      sections: [
        { id: 's-what', title: 'What happened', questions: [
          { id: 'q-when', label: 'Date and time of the incident', type: 'datetime', required: true, fieldKey: 'record_date' },
          { id: 'q-type', label: 'Incident type', type: 'dropdown', required: true, lookupKey: 'event_types' },
          { id: 'q-sev', label: 'Severity', type: 'dropdown', required: true, lookupKey: 'severity_levels' },
          { id: 'q-crit', label: 'Critical risk involved', type: 'dropdown', required: false, lookupKey: 'critical_risks', fieldKey: 'critical_risk' },
          { id: 'q-loc', label: 'Exact location', type: 'text', required: true },
          txt('q-desc', 'Description'),
          photo('q-photo', 'Photos of the scene'),
        ] },
        { id: 's-involved', title: 'People and plant involved', questions: [
          { id: 'q-people', label: 'People involved', type: 'person', multiple: true, required: false },
          yn('q-injured', 'Was anyone hurt?', { fieldKey: 'injury' }),
          txt('q-injury', 'Injury details and treatment given', { required: false }),
          { id: 'q-assets', label: 'Plant or equipment involved', type: 'asset', multiple: true, required: false },
        ] },
        { id: 's-immediate', title: 'Immediate actions', questions: [
          yn('q-made-safe', 'Area made safe'),
          txt('q-actions', 'Immediate actions taken'),
          yn('q-client', 'Client notified', { required: false }),
        ] },
        { id: 's-investigation', title: 'Investigation', questions: [
          { id: 'q-inv', label: 'Does this need an investigation?', type: 'dropdown', required: true, fieldKey: 'investigation_required',
            options: ['Yes', 'No', 'Not sure – HSE to decide'] },
        ] },
      ],
    },
  },
  {
    name: 'Hazard Report',
    description: 'Report a hazard before it hurts someone: what it is, how bad it could be and what you did about it.',
    category: 'safety_event',
    marker: 'q-hz-desc',
    schema: {
      settings: { requireProject: true, requireSignOff: false, kind: 'hazard' },
      sections: [
        { id: 's-hz', title: 'The hazard', questions: [
          { id: 'q-hz-date', label: 'Date', type: 'date', required: true, fieldKey: 'record_date' },
          txt('q-hz-desc', 'Describe the hazard'),
          { id: 'q-hz-cat', label: 'Hazard category', type: 'dropdown', required: true, lookupKey: 'hazard_categories' },
          { id: 'q-hz-crit', label: 'Critical risk', type: 'dropdown', required: false, lookupKey: 'critical_risks', fieldKey: 'critical_risk' },
          { id: 'q-hz-loc', label: 'Exact location', type: 'text', required: true },
          photo('q-hz-photo', 'Photo of the hazard'),
        ] },
        { id: 's-hz-risk', title: 'Risk rating', questions: [
          { id: 'q-hz-like', label: 'Likelihood', type: 'dropdown', required: true, fieldKey: 'likelihood',
            options: ['1 – Rare', '2 – Unlikely', '3 – Possible', '4 – Likely', '5 – Almost certain'] },
          { id: 'q-hz-cons', label: 'Consequence', type: 'dropdown', required: true, fieldKey: 'consequence',
            options: ['1 – Insignificant', '2 – Minor', '3 – Moderate', '4 – Major', '5 – Catastrophic'] },
          { id: 'q-hz-rating', label: 'Risk rating', type: 'dropdown', required: true, fieldKey: 'risk_rating',
            options: ['Low', 'Medium', 'High', 'Extreme'],
            helpText: 'Likelihood × consequence: 1–4 Low, 5–9 Medium, 10–16 High, 20–25 Extreme. The app fills this in for you.' },
        ] },
        { id: 's-hz-control', title: 'Immediate control', questions: [
          txt('q-hz-control', 'What did you do to control it?'),
          yn('q-hz-safe', 'Is the area safe now?', { fieldKey: 'made_safe' }),
        ] },
      ],
    },
  },
  ...CCV.map(ccvTemplate),
  {
    name: 'General Workplace Inspection',
    description: 'Walk the site and check access, work at height, plant, electrical, substances, fire and amenities.',
    category: 'audit',
    marker: 'q-gi-access',
    schema: {
      settings: { requireProject: true, requireSignOff: true, kind: 'inspection' },
      sections: [
        { id: 's-gi-house', title: 'Access and housekeeping', questions: [
          pf('q-gi-access', 'Access and exit routes clear and marked', { photoOnFail: true }),
          pf('q-gi-house', 'Work areas tidy; no trip hazards', { photoOnFail: true }),
          pf('q-gi-light', 'Lighting enough for the work', {}),
          pf('q-gi-signs', 'Safety signs and site rules displayed', {}),
        ] },
        { id: 's-gi-height', title: 'Work at height and scaffolds', questions: [
          pf('q-gi-scaff', 'Scaffolds tagged and inspected in the last 30 days', { critical: true, photoOnFail: true }),
          pf('q-gi-edges', 'Open edges and penetrations protected', { critical: true, photoOnFail: true }),
          pf('q-gi-ladders', 'Ladders industrial rated, in good condition and secured', { photoOnFail: true }),
        ] },
        { id: 's-gi-plant', title: 'Plant and electrical', questions: [
          pf('q-gi-prestart', 'Plant pre-starts done today', {}),
          pf('q-gi-tags', 'Electrical tools and leads tested and tagged in date', { critical: true, photoOnFail: true }),
          pf('q-gi-rcd', 'RCDs in use', { critical: true }),
          pf('q-gi-zones', 'Exclusion zones around operating plant', { critical: true, photoOnFail: true }),
        ] },
        { id: 's-gi-subs', title: 'Hazardous substances and fire', questions: [
          pf('q-gi-sds', 'Chemicals labelled with SDS on site', {}),
          pf('q-gi-fire', 'Fire extinguishers in date and accessible', {}),
          pf('q-gi-spill', 'Spill kit available', {}),
        ] },
        { id: 's-gi-amen', title: 'Amenities and first aid', questions: [
          pf('q-gi-water', 'Cool drinking water available', {}),
          pf('q-gi-amen', 'Toilets, crib room and shade clean and usable', {}),
          pf('q-gi-fa', 'First aid kit stocked; first aiders known', {}),
          pf('q-gi-emerg', 'Emergency plan and muster point displayed', {}),
        ] },
        { id: 's-gi-close', title: 'Close-out', questions: [
          txt('q-gi-notes', 'General observations', { required: false }),
          photo('q-gi-photo', 'Site overview photo', true),
          sig('q-gi-sig', 'Inspector signature'),
        ] },
      ],
    },
  },
  {
    name: 'Ladder Pre-Use Check',
    description: 'Check a ladder before you use it.',
    category: 'plant_prestart',
    marker: 'q-l-stiles',
    schema: {
      settings: { requireProject: true, requireVehicle: true, requireSignOff: false, assetCategory: 'ladder', kind: 'prestart' },
      sections: [
        { id: 's-l-check', title: 'Condition', questions: [
          pf('q-l-stiles', 'Stiles straight with no cracks, dents or corrosion', { critical: true, photoOnFail: true }),
          pf('q-l-rungs', 'Rungs or steps tight, clean and not bent', { critical: true, photoOnFail: true }),
          pf('q-l-feet', 'Feet and non-slip pads in place', { critical: true }),
          pf('q-l-braces', 'Spreaders, locks and braces work (step and extension ladders)', { critical: true }),
          pf('q-l-label', 'Industrial rating and load label readable', {}),
        ] },
        { id: 's-l-setup', title: 'Set-up', questions: [
          pf('q-l-ground', 'On firm, level ground', {}),
          pf('q-l-secure', 'Secured at the top or footed by a second person', { critical: true }),
          pf('q-l-angle', 'Extension ladder at 1 in 4 and 1 m above the landing', {}),
        ] },
        { id: 's-l-sign', title: 'User', questions: [
          yn('q-l-fit', 'The ladder is safe to use and right for the task', { critical: true }),
          sig('q-l-sig', 'Signature'),
        ] },
      ],
    },
  },
  {
    name: 'Electrical Equipment Pre-Use Check',
    description: 'Check portable tools, leads and RCDs before use.',
    category: 'plant_prestart',
    marker: 'q-e-tag',
    schema: {
      settings: { requireProject: true, requireVehicle: true, requireSignOff: false, assetCategory: 'electrical', kind: 'prestart' },
      sections: [
        { id: 's-e-check', title: 'Condition', questions: [
          pf('q-e-tag', 'Test and tag in date', { critical: true, photoOnFail: true }),
          pf('q-e-lead', 'Lead and plug undamaged; no exposed wires, joins or tape', { critical: true, photoOnFail: true }),
          pf('q-e-case', 'Casing undamaged', { photoOnFail: true }),
          pf('q-e-guard', 'Guards fitted and working', { critical: true }),
          pf('q-e-switch', 'On/off switch works', { critical: true }),
          pf('q-e-rcd', 'RCD push-button tested today', { critical: true }),
        ] },
        { id: 's-e-sign', title: 'User', questions: [
          yn('q-e-fit', 'The equipment is safe to use', { critical: true }),
          sig('q-e-sig', 'Signature'),
        ] },
      ],
    },
  },
  {
    // Earthmoving plant now sits under Mobile Plant on the register.
    name: 'Daily Plant Pre-Start – Earthmoving',
    replaces: 'Daily Plant Pre-Start – Earthmoving',
    description: 'Operator pre-start for excavators, loaders, dozers and other mobile plant.',
    category: 'plant_prestart',
    marker: '"assetCategory":"mobile_plant"',
    schema: {
      settings: { requireProject: true, requireSignOff: true, assetCategory: 'mobile_plant', kind: 'prestart' },
      sections: [
        { id: 's-details', title: 'Plant Details', questions: [
          { id: 'q-plant', label: 'Plant category', type: 'dropdown', required: true, lookupKey: 'plant_categories' },
          { id: 'q-fleet', label: 'Fleet / asset number', type: 'text', required: true },
          { id: 'q-hours', label: 'Hour meter reading', type: 'number', required: true, unit: 'hrs' },
        ] },
        { id: 's-walk', title: 'Walk-around Inspection', questions: [
          pf('q-fluids', 'Engine oil, coolant & hydraulic levels OK', { photoOnFail: true }),
          pf('q-leaks', 'No visible leaks or damaged hoses', { photoOnFail: true }),
          pf('q-tracks', 'Tracks / tyres & undercarriage condition', { photoOnFail: true }),
          pf('q-glass', 'Windows, mirrors & cameras clean and undamaged', {}),
        ] },
        { id: 's-cab', title: 'In-Cab & Safety Systems', questions: [
          pf('q-seatbelt', 'Seatbelt functional', { critical: true }),
          pf('q-alarm', 'Reversing alarm & beacon operational', { critical: true }),
          pf('q-brakes', 'Service & park brakes tested', { critical: true }),
          yn('q-fire', 'Fire extinguisher present and tagged'),
        ] },
        { id: 's-sign', title: 'Operator Sign-off', questions: [
          yn('q-fit', 'I am fit for work and the plant is safe to operate'),
          sig('q-sig', 'Operator signature'),
        ] },
      ],
    },
  },
  {
    name: 'Daily Work Log',
    replaces: 'Daily Field Report',
    description: 'Shift log: pre-starts, crew, plant, task progress, delays and notes.',
    category: 'daily_field_report',
    marker: 'q-tasks',
    schema: {
      settings: { requireProject: true, requireSignOff: true, kind: 'worklog' },
      sections: [
        { id: 's-shift', title: 'Shift', questions: [
          { id: 'q-shift', label: 'Shift', type: 'dropdown', required: true, options: ['Day', 'Night'] },
          { id: 'q-weather', label: 'Weather', type: 'dropdown', required: true, options: ['Fine', 'Hot (over 35°C)', 'Wet', 'Windy', 'Storm / lightning'] },
          yn('q-prestarts', 'All plant pre-starts done before work started?', { fieldKey: 'prestarts_done' }),
          txt('q-prestart-notes', 'Pre-start and toolbox notes', { required: false }),
        ] },
        { id: 's-crew', title: 'Crew and hours', questions: [
          { id: 'q-crew', label: 'Crew on site', type: 'table', required: true, columns: [
            { id: 'name', label: 'Name', type: 'text' }, { id: 'role', label: 'Role', type: 'text' }, { id: 'hours', label: 'Hours', type: 'number' }] },
        ] },
        { id: 's-plant', title: 'Plant and equipment', questions: [
          { id: 'q-plant-assets', label: 'Plant used', type: 'asset', multiple: true, required: false },
          { id: 'q-plant', label: 'Plant hours', type: 'table', required: false, columns: [
            { id: 'plant', label: 'Plant / fleet no.', type: 'text' }, { id: 'plant_hours', label: 'Hours', type: 'number' }] },
        ] },
        { id: 's-progress', title: 'Task progress', questions: [
          { id: 'q-tasks', label: 'Tasks', type: 'table', required: false, columns: [
            { id: 'task', label: 'Task', type: 'text' }, { id: 'location', label: 'Area', type: 'text' }, { id: 'progress', label: '% complete', type: 'number' }] },
          txt('q-work', 'Work completed'),
          photo('q-photos', 'Progress photos'),
        ] },
        { id: 's-delays', title: 'Delays and notes', questions: [
          { id: 'q-delay-type', label: 'Main delay', type: 'dropdown', required: true, fieldKey: 'delay_type',
            options: ['None', 'Weather', 'Client or permit', 'Plant breakdown', 'Materials', 'Access', 'Other'] },
          { id: 'q-delay-hours', label: 'Hours lost', type: 'number', required: false, unit: 'hrs', fieldKey: 'delay_hours' },
          txt('q-delays', 'Delays, issues and notes', { required: false }),
        ] },
        { id: 's-sign', title: 'Safety and sign-off', questions: [
          yn('q-incidents', 'Were there any incidents or near misses this shift?', { helpText: 'If yes, also log an Incident Report.' }),
          sig('q-sig', 'Supervisor signature'),
        ] },
      ],
    },
  },
  {
    name: 'Vehicle Pre-Start',
    replaces: 'Vehicle Pre-Start',
    description: 'Daily pre-start for utes, trucks and HIABs on the plant register.',
    category: 'plant_prestart',
    marker: '"assetCategory":"vehicle"',
    schema: null, // filled below from the current version, with settings.assetCategory added
  },
];

// Vehicle Pre-Start keeps its questions; only its settings change.
const vehicle = TEMPLATES.find((t) => t.name === 'Vehicle Pre-Start');
vehicle.schemaPatch = { settings: { requireProject: true, requireVehicle: true, requireSignOff: false, assetCategory: 'vehicle', kind: 'prestart' } };

writeFileSync(resolve(ROOT, 'app/src/lib/api/opsTemplates.json'), JSON.stringify(TEMPLATES, null, 1) + '\n');

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let sql = `-- Ops platform form templates (generated by scripts/gen-ops-templates.mjs; edit that file, not this one).
-- New templates are added once; existing ones get a new published version, so records
-- already filled in keep the version they were made with.
create or replace function pg_temp.ops_publish(p_name text, p_replaces text, p_description text,
  p_category public.template_category, p_marker text, p_schema jsonb, p_patch jsonb)
returns void language plpgsql as $f$
declare
  t   public.form_templates%rowtype;
  cur jsonb;
  s   jsonb := p_schema;
  v_id uuid;
begin
  select * into t from public.form_templates
   where name in (p_name, coalesce(p_replaces, p_name)) and category = p_category
   order by (name = p_name) desc limit 1;
  if t.id is null then
    if p_replaces is not null and p_replaces <> p_name then
      return; -- the template it replaces was removed or renamed by an Admin: leave it alone
    end if;
    if s is null then return; end if;
    insert into public.form_templates (name, description, category, draft_schema, status, has_unpublished_changes)
    values (p_name, p_description, p_category, s, 'published', false) returning * into t;
    insert into public.form_template_versions (template_id, version, name, category, schema, change_note)
    values (t.id, 1, p_name, p_category, s, 'Starter template') returning id into v_id;
    update public.form_templates set current_version = 1, current_version_id = v_id, has_unpublished_changes = false where id = t.id;
    return;
  end if;
  if p_replaces is null then
    return; -- already there
  end if;
  select schema into cur from public.form_template_versions where id = t.current_version_id;
  if position(p_marker in coalesce(cur::text, '')) > 0 or position(replace(p_marker, ':', ': ') in coalesce(cur::text, '')) > 0 then
    return; -- already up to date
  end if;
  if s is null then
    s := coalesce(cur, t.draft_schema) || p_patch;
  end if;
  insert into public.form_template_versions (template_id, version, name, category, schema, change_note)
  values (t.id, t.current_version + 1, p_name, p_category, s, 'Ops platform update') returning id into v_id;
  update public.form_templates
     set name = p_name, description = p_description, draft_schema = s,
         current_version = t.current_version + 1, current_version_id = v_id, has_unpublished_changes = false
   where id = t.id;
end $f$;

`;
for (const t of TEMPLATES) {
  sql += `select pg_temp.ops_publish(${q(t.name)}, ${t.replaces ? q(t.replaces) : 'null'}, ${q(t.description)}, ${q(t.category)}, ${q(t.marker)},\n  ${t.schema ? q(JSON.stringify(t.schema)) + '::jsonb' : 'null'}, ${t.schemaPatch ? q(JSON.stringify(t.schemaPatch)) + '::jsonb' : 'null'});\n`;
}
sql += `
-- Field Leadership activity types for the CCVs and safety walks.
insert into public.lookup_values (list_key, label, sort_order)
select 'leadership_activities', x.label, x.ord from (values ('Critical control verification (CCV)', 0)) x(label, ord)
 where exists (select 1 from public.lookup_lists where key = 'leadership_activities')
on conflict (list_key, label) do nothing;
`;
writeFileSync(resolve(ROOT, 'supabase/migrations/20261203000100_ops_templates.sql'), sql);
console.log(`${TEMPLATES.length} templates written`);
