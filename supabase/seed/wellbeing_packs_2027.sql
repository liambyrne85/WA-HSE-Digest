-- Monthly wellbeing packs: December 2026 and the 2027 topic plan.
-- Loaded into the live app so the Wellbeing page (and the intranet embed) shows
-- a topic every month and rolls over on the 1st with no manual step.
-- A month that already has a pack is skipped. Re-importing a fuller pack for a
-- month in the app (Wellbeing › Import pack) archives the one loaded here.
with packs(m, topic, intro, tips, extra) as (values
  ('2026-12-01', 'Sleep and shift work',
   'Long rosters, hot nights and broken sleep add up. This month is about getting proper rest on swings and nights, and spotting when a mate is running on empty.',
   '["Make your room dark and cool: block the window, earplugs in, phone face down.", "Keep the same wind-down for 30 minutes before bed, on days and on nights.", "On your first day home, nap for 90 minutes, not all day, so you sleep that night."]',
   '[{"name": "Sleep Health Foundation", "url": "https://www.sleephealthfoundation.org.au", "summary": "Free fact sheets on sleep and shift work. See a GP about ongoing sleep problems."}]'),
  ('2027-01-01', 'Heat and hydration',
   'January is the hottest month on most WA sites. This month is about drinking enough, knowing the early signs of heat illness and doing the heavy work in the cooler part of the day.',
   '["Drink before you are thirsty: a cup of water every 15 to 20 minutes in the heat.", "Watch your mates for headaches, cramps, dizziness or confusion, and stop work if you see them.", "Do the heavy work early, take breaks in the shade and check your urine colour: pale is good."]',
   '[{"name": "Healthdirect", "phone": "1800 022 222", "url": "https://www.healthdirect.gov.au", "summary": "Free health advice from a registered nurse, 24/7."}]'),
  ('2027-02-01', 'Workload and work pressure',
   'Back at work after the break, the list can pile up fast. This month is about setting priorities, taking your breaks and raising workload early, before it turns into stress.',
   '["At the start of each shift, agree the top three jobs with your supervisor.", "Take your full breaks away from the work area, even on busy days.", "If the workload is not doable, say so early and suggest what could wait."]',
   '[{"name": "MindSpot", "phone": "1800 61 44 34", "url": "https://www.mindspot.org.au", "summary": "Free online and phone clinic for stress, anxiety and low mood."}]'),
  ('2027-03-01', 'Respect at work',
   'Everyone has the right to work without bullying, harassment or discrimination. This month is about knowing what is not okay, what to do if it happens to you or a mate, and how to report it.',
   '["If it is safe, call it out at the time, or check in with the person afterwards.", "Write down what happened, when, and who saw it.", "Report it to your supervisor or HR, or use the free services below if they are involved."]',
   '[{"name": "1800RESPECT", "phone": "1800 737 732", "url": "https://www.1800respect.org.au", "summary": "Sexual harassment, sexual assault or family violence, 24/7."}, {"name": "Respect@Work Information Service", "phone": "1300 656 419", "summary": "Information about workplace sexual harassment."}, {"name": "Equal Opportunity Commission (WA)", "phone": "(08) 9216 3900", "summary": "Discrimination or sexual harassment complaints. Country callers 1800 198 149."}]'),
  ('2027-04-01', 'Health checks and flu vaccination',
   'Flu season starts in winter, and it spreads fast in camps and crib rooms. This month is about getting your flu shot early and booking the health checks that are easy to put off on a roster.',
   '["Book your flu shot for April or May, at a pharmacy or GP on your R&R.", "If you have not had a GP check-up in two years, book one: blood pressure, cholesterol and blood sugar.", "If you are sick, report to the medic or stay home, rather than sharing it around camp."]',
   '[{"name": "Healthdirect", "phone": "1800 022 222", "url": "https://www.healthdirect.gov.au", "summary": "Free health advice from a registered nurse, 24/7."}]'),
  ('2027-05-01', 'Money worries',
   'Money stress follows you to site. This month is about budgeting around rosters, getting ready for tax time and knowing where to find free, confidential financial counselling.',
   '["Plan your budget around your pay cycle, not your swing, so the R&R weeks are covered.", "List your debts and call your lender early if you are falling behind: most have hardship options.", "Get your receipts together for tax time before 30 June."]',
   '[{"name": "National Debt Helpline", "phone": "1800 007 007", "url": "https://ndh.org.au", "summary": "Free financial counselling, 9:30 am to 4:30 pm weekdays."}]'),
  ('2027-06-01', 'Men''s health',
   'Men''s Health Week is in mid-June. This month is about the health checks men tend to skip, talking about problems before they build up, and keeping family life on track around rosters.',
   '["Book a GP check-up on your next R&R and ask which checks suit your age.", "Tell one person how you are actually going this week.", "Before you fly out, plan one thing with your partner or kids for your next break."]',
   '[{"name": "MATES in Construction and MATES in Mining", "phone": "1300 642 111", "url": "https://mates.org.au", "summary": "Support for construction and mining workers and their families, 24/7."}, {"name": "MensLine Australia", "phone": "1300 78 99 78", "url": "https://mensline.org.au", "summary": "Phone and online counselling for men, 24/7."}]'),
  ('2027-07-01', 'Alcohol, smoking and vaping',
   'Dry July is a good time to take a month off, or cut back. This month is about drinking less on R&R, quitting smoking or vaping, and where to get free help.',
   '["Set a limit before you start drinking, and alternate with water.", "Plan your first few days home without a big session.", "If you want to quit smoking or vaping, call Quitline: it is free and they can call you back."]',
   '[{"name": "Quitline", "phone": "13 7848", "summary": "Help to quit smoking or vaping, 8 am to 8 pm weekdays and 10 am to 5 pm Saturday."}, {"name": "Alcohol and Drug Support Line (WA)", "phone": "(08) 9442 5000", "summary": "24/7. Country callers 1800 198 024."}]'),
  ('2027-08-01', 'Healthy body',
   'August is Tradies National Health Month. This month is about staying active, eating well on site and looking after your back, shoulders and knees.',
   '["Warm up for five minutes before heavy or awkward work.", "At the mess, fill half your plate with vegetables and go easy on seconds.", "Get 30 minutes of walking or activity on most days, on site and at home."]',
   '[{"name": "LiveLighter (Cancer Council WA)", "url": "https://livelighter.com.au", "summary": "Free online tools and meal plans."}]'),
  ('2027-09-01', 'Looking out for a mate',
   'R U OK? Day is on 9 September 2027. This month is about spotting when a mate is doing it tough, starting the conversation, and pointing them to help.',
   '["Look for changes: quieter, short-tempered, not sleeping, drinking more.", "Ask \"Are you okay?\", then listen without trying to fix it.", "Help them take the next step, like MATES, their GP or a line below, and check in again in a few days."]',
   '[{"name": "MATES in Construction and MATES in Mining", "phone": "1300 642 111", "url": "https://mates.org.au", "summary": "Support for construction and mining workers and their families, 24/7."}, {"name": "Lifeline", "phone": "13 11 14", "url": "https://www.lifeline.org.au", "summary": "Crisis support, 24/7."}]'),
  ('2027-10-01', 'Stress and mental health',
   'October is Mental Health Month and Safe Work Month. This month is about managing stress, spotting burnout early and using the free programs and counselling available to you.',
   '["Notice your early signs of stress, like poor sleep, a short fuse or headaches.", "Each day, do one thing that helps you switch off: a walk, a call home, the gym.", "If it lasts more than two weeks, talk to your GP or call MATES on 1300 642 111."]',
   '[{"name": "MindSpot", "phone": "1800 61 44 34", "url": "https://www.mindspot.org.au", "summary": "Free online and phone clinic for stress, anxiety and low mood."}, {"name": "Medicare Mental Health", "phone": "1800 595 212", "summary": "Help finding mental health care, 8:30 am to 5 pm weekdays."}]'),
  ('2027-11-01', 'Sun safety and skin checks',
   'UV in WA is high for most of the year and peaks in summer. This month is about protecting your skin on site and getting new or changing spots checked early.',
   '["Slip, slop, slap, seek and slide: shirt, sunscreen, hat, shade and sunnies.", "Reapply sunscreen every two hours, and after sweating.", "Check your skin each month and see a GP about any new or changing spot."]',
   '[{"name": "Cancer Council", "phone": "13 11 20", "url": "https://www.cancer.org.au", "summary": "Information and support on sun protection and skin checks."}]'),
  ('2027-12-01', 'Sleep, fatigue and the break',
   'The end of the year means long drives, late nights and broken routines. This month is about sleep on rosters, driving home safely after a swing and getting proper rest over the break.',
   '["Do not drive home straight after a night shift: sleep first, or get a lift.", "On long drives, stop every two hours and swap drivers if you can.", "Keep a regular bedtime over the holidays, so the first swing back is not a struggle."]',
   '[{"name": "Sleep Health Foundation", "url": "https://www.sleephealthfoundation.org.au", "summary": "Free fact sheets on sleep and shift work. See a GP about ongoing sleep problems."}]')
)
insert into public.wellbeing_resources (kind, title, summary, month, content)
select 'pack', 'Wellbeing pack – ' || trim(to_char(p.m::date, 'FMMonth YYYY')), p.intro, p.m::date,
       jsonb_build_object('main_topic', p.topic, 'intro', p.intro, 'tips', p.tips::jsonb, 'videos', '[]'::jsonb,
                          'extra_support', p.extra::jsonb, 'checked_on', '2026-12-08')
  from packs p
 where not exists (select 1 from public.wellbeing_resources r
                    where r.kind = 'pack' and r.archived_at is null and r.month = p.m::date);
