/** BCS SharePoint (the intranet). People Development links out to these pages and lists. */
export const SP_SITE = 'https://byrnecontracting.sharepoint.com/sites/BCS';

const procedure = (no: string) => `${SP_SITE}/MgmtSystem/Forms/Procedures.aspx?FilterField1=Doc_x0020_No_x002e_&FilterValue1=${no}`;

export const SP_LINKS = {
  leadership: `${SP_SITE}/SitePages/Leadership.aspx`,
  /** New item form on the Training requests list. Supervisors fill it in; the Director of Corporate Services approves. */
  requestTraining: `${SP_SITE}/Lists/TrainingRequests/NewForm.aspx`,
  trainingRequests: `${SP_SITE}/Lists/TrainingRequests`,
  opportunities: `${SP_SITE}/Lists/DevelopmentOpportunities`,
  pathwaysProcedure: procedure('BCS-CS-PRO-002'),
  trainingProcedure: procedure('BCS-CS-PRO-001'),
} as const;

/** True when the app sits inside another page (a SharePoint page). */
export const inFrame = () => { try { return window.self !== window.top; } catch { return true; } };

/** Inside SharePoint, open intranet links in the whole window, not in the frame; otherwise in a new tab. */
export const spTarget = () => (inFrame() ? '_top' : '_blank');
