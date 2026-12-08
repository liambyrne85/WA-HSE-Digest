// "Support and tools for staff", from the Staff Wellbeing and Fatigue Survey (December 2026).
// The document's placeholders are filled with where to go in this app; MATES in Construction and MATES in Mining are listed under Support on the Wellbeing page.

export interface GuideTopic {
  key: string;
  title: string;
  /** survey questions this topic answers */
  from: string;
  note?: string;
  self: string[];
  raise: string[];
  escalate: string[];
}

export const HELP_STEPS = [
  { title: 'Do it yourself', body: 'Start with the self-help steps for your issue below. Everyday tiredness, stress and pressure often improve with these.' },
  { title: 'Raise it at work', body: "Talk to your supervisor, HR or your Safety and Health Representative, or call MATES on 1300 642 111. Do this when self-help hasn't worked within about two weeks, the cause is at work, or it is affecting your safety." },
  { title: 'Escalate', body: "Go to HR or your manager's manager, then the free external services below. Do this when it isn't resolved at work, your supervisor is involved, or it is serious." },
];

export const URGENT = 'Urgent at any step: if you or someone else is in danger, call 000. For crisis support, call Lifeline on 13 11 14 or 13YARN on 13 92 76.';

export const GUIDE: GuideTopic[] = [
  {
    key: 'fatigue', title: 'Fatigue and sleep', from: 'Daily fatigue check',
    self: [
      'Aim for 7 to 9 hours of sleep in every 24 hours, on a regular schedule for each shift type.',
      'Keep your bedroom cool (about 16 to 20°C), dark and quiet.',
      'Take all your scheduled breaks, away from your work area if you can. A 15 to 20 minute nap can boost alertness.',
      "Use caffeine early in your shift, not close to bedtime, and don't use alcohol to help you sleep.",
    ],
    raise: [
      "Your daily fatigue check is amber or red, or you feel too tired to do a task safely. Stop, or don't start, safety-critical work and tell your supervisor.",
      'Your roster, call-outs, overtime or travel leave you without enough sleep.',
      'You have a near miss because of tiredness. Report it in Report & Safety.',
    ],
    escalate: [
      "You are too tired to drive. Don't drive: rest first or ask for a lift.",
      'Sleep problems happen more than 3 times a week for several weeks. See your GP.',
      "Fatigue risks aren't fixed after you have raised them. Contact WorkSafe WA on 1300 307 877.",
      'You can stop or refuse work that would put you at serious and immediate risk, such as operating machinery while fatigued.',
    ],
  },
  {
    key: 'workload', title: 'Workload and work pressure', from: 'M3a to M3f',
    self: [
      'List your tasks and pick the priorities for the week. Say "not now" to new work that won\'t fit.',
      'Take your breaks and finish on time where you can.',
      "Ask questions early when expectations or changes aren't clear.",
    ],
    raise: [
      'Your workload is regularly more than you can do in normal hours.',
      "You are unsure what is expected of you, or a change affecting you hasn't been explained.",
      'Ask your supervisor for a one-on-one to review workload, priorities, your position description or flexible work.',
    ],
    escalate: [
      "Nothing changes after you've raised it with your supervisor. Talk to HR or your manager's manager.",
      'It is still not resolved at work. WorkSafe WA takes complaints about psychosocial hazards on 1300 307 877.',
    ],
  },
  {
    key: 'stress', title: 'Stress, burnout and low mood', from: 'M5 and M6',
    self: [
      'Keep up the basics: sleep, regular movement, eating well and time with people you enjoy.',
      "Don't use alcohol to cope.",
      "Try a free online program, such as MindSpot's courses.",
      'Talk to someone you trust.',
    ],
    raise: [
      'Work is the main cause. Talk to your supervisor or HR about what would help.',
      'You would like confidential counselling. Call MATES on 1300 642 111, 24 hours a day (see Support on this page).',
    ],
    escalate: [
      "You've felt worried, sad, down or not yourself for 2 weeks or more, or it is affecting your work or relationships. See your GP, or call Medicare Mental Health on 1800 595 212 for help finding care.",
      'You have thoughts of suicide or self-harm. Call Lifeline on 13 11 14 or 13YARN on 13 92 76 now, or 000 if you are in danger.',
    ],
  },
  {
    key: 'behaviour', title: 'Bullying, harassment, discrimination or conflict', from: 'M4',
    note: 'Sexual harassment, discrimination, threats and violence are never yours to manage alone. Skip straight to step 2 or 3.',
    self: [
      'Keep a record: dates, what happened, who saw it, and any messages.',
      'For a disagreement or minor conflict, talk it through calmly with the other person, if you feel safe to.',
      'Read the BCS workplace behaviour policy so you know your options. HR can give you a copy.',
    ],
    raise: [
      "The behaviour is repeated, or keeps happening after you've spoken up.",
      "You don't feel safe raising it with the person yourself.",
      "Report it to your supervisor or HR. If your supervisor is involved, go straight to HR or your manager's manager.",
      'Both people are willing to try mediation. Ask HR to arrange it.',
    ],
    escalate: [
      "It isn't resolved at work. Contact WorkSafe WA (1300 307 877), the Equal Opportunity Commission for discrimination or sexual harassment, or the WA Industrial Relations Commission for an order to stop bullying or sexual harassment.",
      'You need support after sexual harassment or assault. Call 1800RESPECT on 1800 737 732, any time.',
      'A crime may have happened, such as assault or threats. Call police on 131 444, or 000 in an emergency.',
    ],
  },
  {
    key: 'aggression', title: 'Aggression from the public, or a traumatic incident', from: 'M4',
    self: [
      'Leave the situation if you can and get somewhere safe.',
      'Afterwards, rest, talk to people you trust and keep to your usual routine.',
    ],
    raise: [
      'Any aggression or violence happens, even if no one was hurt. Always report it to your supervisor and in Report & Safety.',
      'You were involved in or saw a distressing event. Ask for a debrief or call MATES on 1300 642 111.',
    ],
    escalate: [
      'Someone is in danger. Call 000.',
      'Distress, flashbacks or poor sleep last 2 weeks or more. See your GP.',
    ],
  },
  {
    key: 'environment', title: 'Physical work environment', from: 'M3i',
    self: [
      'Set up your workstation, vehicle or tools to suit you, and use the PPE provided.',
      'In hot weather, drink water often and take breaks in the shade or a cool area.',
    ],
    raise: [
      'You notice a hazard, or equipment is faulty. Report it to your supervisor, your Safety and Health Representative, or in Report & Safety.',
      'You need a workstation or heat-stress assessment.',
    ],
    escalate: [
      "A hazard isn't fixed after you've reported it. Contact WorkSafe WA on 1300 307 877.",
      'There is a serious and immediate risk. Stop work, make the area safe and tell your supervisor straight away.',
    ],
  },
  {
    key: 'health', title: 'Health habits and money worries', from: 'M7 and M8',
    self: [
      "Use LiveLighter's free meal plans and workouts to eat well and move more.",
      'Call Quitline on 13 7848 for free help to quit smoking or vaping.',
      'Call the National Debt Helpline on 1800 007 007 for free financial counselling.',
      'Join workplace health activities, such as health checks and flu vaccinations.',
    ],
    raise: [
      "You want support that isn't on offer yet. Tell HR, or say so in the monthly survey.",
      'A health issue is affecting your work. Talk to your supervisor or HR about adjustments.',
    ],
    escalate: [
      'Your alcohol or drug use worries you, or affects your work. Call the WA Alcohol and Drug Support Line on (08) 9442 5000 (24/7), or see your GP.',
      'You have ongoing health concerns. See your GP.',
    ],
  },
];

export interface ExternalService { need: string; name: string; contact: string; phone?: string }

export const SERVICES: ExternalService[] = [
  { need: 'Crisis support or suicidal thoughts', name: 'Lifeline', contact: '13 11 14, 24/7', phone: '131114' },
  { need: 'Crisis support for Aboriginal and Torres Strait Islander people', name: '13YARN', contact: '13 92 76, or text 0447 139 276, 24/7', phone: '139276' },
  { need: 'Finding mental health care (not a crisis line)', name: 'Medicare Mental Health', contact: '1800 595 212, 8:30 am to 5 pm weekdays', phone: '1800595212' },
  { need: 'Stress, anxiety or low mood', name: 'MindSpot (free online and phone clinic)', contact: '1800 61 44 34; online assessment any time', phone: '1800614434' },
  { need: 'Mental health, alcohol or drug concerns (WA)', name: 'Here For You Support Line', contact: '1800 437 348, 7 am to 10 pm daily', phone: '1800437348' },
  { need: 'Alcohol or drug use (WA)', name: 'Alcohol and Drug Support Line', contact: '(08) 9442 5000, or 1800 198 024 for country callers, 24/7', phone: '0894425000' },
  { need: 'Quitting smoking or vaping', name: 'Quitline', contact: '13 7848, 8 am to 8 pm weekdays and 10 am to 5 pm Saturday', phone: '137848' },
  { need: 'Sexual harassment, sexual assault or family violence', name: '1800RESPECT', contact: '1800 737 732, 24/7', phone: '1800737732' },
  { need: 'Information about workplace sexual harassment', name: 'Respect@Work Information Service', contact: '1300 656 419', phone: '1300656419' },
  { need: 'Discrimination or sexual harassment complaints (WA)', name: 'Equal Opportunity Commission', contact: '(08) 9216 3900, or 1800 198 149 for country callers', phone: '0892163900' },
  { need: 'Orders to stop bullying or sexual harassment (WA)', name: 'WA Industrial Relations Commission', contact: '1800 624 263', phone: '1800624263' },
  { need: 'Unsafe work, fatigue or psychosocial hazards not being fixed', name: 'WorkSafe WA', contact: '1300 307 877', phone: '1300307877' },
  { need: 'Money worries', name: 'National Debt Helpline', contact: '1800 007 007, 9:30 am to 4:30 pm weekdays', phone: '1800007007' },
  { need: 'Healthy eating and physical activity', name: 'LiveLighter (Cancer Council WA)', contact: 'Free online tools and meal plans' },
  { need: 'Sleep and shift work', name: 'Sleep Health Foundation fact sheets', contact: 'Online; see a GP about ongoing sleep problems' },
];
