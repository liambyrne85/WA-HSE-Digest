import { useEffect } from 'react';
import { Navigate, Route, Routes, useMatch, useNavigate } from 'react-router-dom';
import PublicScaffoldPage, { AFTER_LOGIN_KEY } from './pages/PublicScaffoldPage';
import WellbeingInfoPage from './pages/WellbeingInfoPage';
import { DevelopmentShell } from './components/development/DevelopmentShell';
import { SafetyShell } from './components/safety/SafetyShell';
import SafetyHomePage from './pages/safety/SafetyHomePage';
import SafetyFormPage from './pages/safety/SafetyFormPage';
import SafetyDonePage from './pages/safety/SafetyDonePage';
import { AppShell } from './components/layout/AppShell';
import { Spinner } from './components/ui';
import { useAuth } from './contexts/AuthContext';
import type { AccessLevel, AppRole, ModuleKey } from './lib/types';
import CustomisePage from './pages/admin/CustomisePage';
import DashboardPage from './pages/DashboardPage';
import LoginPage from './pages/LoginPage';
import ApprovalsPage from './pages/ApprovalsPage';
import ModulePage from './pages/ModulePage';
import RecordDetailPage from './pages/RecordDetailPage';
import RecordFormPage from './pages/RecordFormPage';
import BrandingPage from './pages/admin/BrandingPage';
import NotFoundPage from './pages/NotFoundPage';
import PendingAccessPage from './pages/PendingAccessPage';
import ProfilePage, { PasswordCard } from './pages/ProfilePage';
import ProjectsPage from './pages/ProjectsPage';
import TrainingPage from './pages/TrainingPage';
import TemplateBuilderPage from './pages/admin/TemplateBuilderPage';
import TemplatesPage from './pages/admin/TemplatesPage';
import PeoplePage from './pages/admin/PeoplePage';
import PersonPage from './pages/PersonPage';
import WorkflowPage from './pages/admin/WorkflowPage';
import PlantPage, { AssetDetailPage } from './pages/VehiclesPage';
import SafetyHubPage from './pages/SafetyHubPage';
import OrgChartPage from './pages/OrgChartPage';
import AccessControlPage from './pages/admin/AccessControlPage';
import WellbeingPage, { WellbeingManagePage } from './pages/WellbeingPage';
import WellbeingPackPage from './pages/WellbeingPackPage';
import WellbeingSurveyPage, { WellbeingSurveyResultsPage } from './pages/WellbeingSurveyPage';
import DevelopmentPage from './pages/DevelopmentPage';
import DevelopmentPersonPage from './pages/DevelopmentTeam';
import ActionsPage from './pages/ActionsPage';
import ActionDetailPage from './pages/ActionDetailPage';
import ScaffoldsPage from './pages/scaffolds/ScaffoldsPage';
import ScaffoldDetailPage from './pages/scaffolds/ScaffoldDetailPage';
import ScaffoldInspectPage from './pages/scaffolds/ScaffoldInspectPage';
import ScaffoldInspectionPage from './pages/scaffolds/ScaffoldInspectionPage';
import ScaffoldSettingsPage from './pages/admin/ScaffoldSettingsPage';
import InvestigationsPage, { InvestigationDetailPage } from './pages/InvestigationsPage';

/** UI-level guard. Real enforcement is Postgres RLS; this just keeps users out of screens they can't use. */
function RequireRole({ roles, children }: { roles: AppRole[]; children: JSX.Element }) {
  const { role } = useAuth();
  if (!role || !roles.includes(role)) return <Navigate to="/" replace />;
  return children;
}

/** Module screens: switched on and at least View (or `min`) for this person. */
function RequireModule({ module, min = 1, children }: { module: ModuleKey; min?: AccessLevel; children: JSX.Element }) {
  const { can, modules, isAdmin } = useAuth();
  const m = modules.find((x) => x.key === module);
  if (!can(module, min) || (m && !m.enabled && !isAdmin)) return <Navigate to="/" replace />;
  return children;
}

/** Administrators and people with full Safety access (HSE Manager). */
function RequireLeader({ children }: { children: JSX.Element }) {
  const { isLeader } = useAuth();
  if (!isLeader) return <Navigate to="/" replace />;
  return children;
}

const HAZARDS = { only: 'hazard' as const, title: 'Hazards', noun: 'hazard', copy: 'Hazards reported in the field, rated by likelihood and consequence, with the control put in place.' };
const INCIDENTS = { not: 'hazard' as const, title: 'Incidents', noun: 'incident', copy: 'Injuries, near misses, damage and environmental incidents. High-severity incidents are escalated automatically.' };

export default function App() {
  const { session, profile, loading } = useAuth();
  const qr = useMatch('/s/:token');
  const wellbeingInfo = useMatch('/wellbeing-info');
  const safetyTool = useMatch('/safety-tool/*');
  const devTool = useMatch('/development-tool/*');
  const nav = useNavigate();
  // Back to the scaffold page a QR code opened, after signing in.
  useEffect(() => {
    if (!session || !profile?.is_active) return;
    let next: string | null = null;
    try { next = sessionStorage.getItem(AFTER_LOGIN_KEY); sessionStorage.removeItem(AFTER_LOGIN_KEY); } catch { /* ignore */ }
    if (next) nav(next, { replace: true });
  }, [session, profile, nav]);

  // A scaff tag's QR page: open to anyone (the server decides if a sign-in is needed).
  if (qr?.params.token) return <PublicScaffoldPage token={qr.params.token} />;
  // Wellbeing for the intranet: open to anyone, made to sit inside a SharePoint page.
  if (wellbeingInfo) return <WellbeingInfoPage />;
  const sParam = (() => { try { return new URLSearchParams(window.location.search).get('s'); } catch { return null; } })();
  if (sParam && /^[0-9a-f]{32,128}$/.test(sParam)) return <PublicScaffoldPage token={sParam} />;
  if (loading) return <div className="flex min-h-screen items-center justify-center"><Spinner /></div>;
  if (!session) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }
  if (!profile || !profile.is_active) return <PendingAccessPage />;
  if (session.mustChangePassword || session.recovery) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-steel-900 p-4">
        <div className="w-full max-w-lg"><PasswordCard required /></div>
      </div>
    );
  }

  // Take 5, Report a Hazard and Report an Incident: their own phone-first screens, made to sit inside SharePoint.
  if (safetyTool) {
    return (
      <SafetyShell>
        <Routes>
          <Route path="/safety-tool" element={<SafetyHomePage />} />
          <Route path="/safety-tool/new/:kind" element={<SafetyFormPage />} />
          <Route path="/safety-tool/done/:id" element={<SafetyDonePage />} />
          <Route path="*" element={<Navigate to="/safety-tool" replace />} />
        </Routes>
      </SafetyShell>
    );
  }

  // My Development: the cut-down version that sits inside the SharePoint Leadership page.
  if (devTool) {
    return (
      <DevelopmentShell>
        <Routes>
          <Route path="/development-tool" element={<RequireModule module="development"><DevelopmentPage tool /></RequireModule>} />
          <Route path="/development-tool/:tab" element={<RequireModule module="development"><DevelopmentPage tool /></RequireModule>} />
          <Route path="*" element={<Navigate to="/development-tool" replace />} />
        </Routes>
      </DevelopmentShell>
    );
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/projects" element={<RequireModule module="projects"><ProjectsPage /></RequireModule>} />
        <Route path="/training" element={<RequireModule module="training"><TrainingPage /></RequireModule>} />
        <Route path="/development" element={<RequireModule module="development"><DevelopmentPage /></RequireModule>} />
        <Route path="/development/person/:id" element={<RequireModule module="development"><DevelopmentPersonPage /></RequireModule>} />
        <Route path="/development/:tab" element={<RequireModule module="development"><DevelopmentPage /></RequireModule>} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/crew" element={<Navigate to="/people" replace />} />
        <Route path="/people" element={<RequireModule module="people"><PeoplePage /></RequireModule>} />
        <Route path="/people/org" element={<OrgChartPage />} />
        <Route path="/people/access" element={<RequireRole roles={['admin']}><AccessControlPage /></RequireRole>} />
        <Route path="/people/:id" element={<PersonPage />} />
        <Route path="/safety" element={<RequireModule module="safety_event"><SafetyHubPage /></RequireModule>} />
        <Route path="/incidents" element={<RequireModule module="safety_event"><ModulePage key="incidents" module="safety_event" view={INCIDENTS} /></RequireModule>} />
        <Route path="/hazards" element={<RequireModule module="safety_event"><ModulePage key="hazards" module="safety_event" view={HAZARDS} /></RequireModule>} />
        <Route path="/wellbeing" element={<RequireModule module="wellbeing"><WellbeingPage /></RequireModule>} />
        <Route path="/wellbeing/manage" element={<RequireModule module="wellbeing" min={4}><WellbeingManagePage /></RequireModule>} />
        <Route path="/wellbeing/survey" element={<RequireModule module="wellbeing" min={2}><WellbeingSurveyPage /></RequireModule>} />
        <Route path="/wellbeing/survey/results" element={<RequireModule module="wellbeing" min={4}><WellbeingSurveyResultsPage /></RequireModule>} />
        <Route path="/wellbeing/pack" element={<RequireModule module="wellbeing"><WellbeingPackPage /></RequireModule>} />
        <Route path="/wellbeing/pack/:month" element={<RequireModule module="wellbeing"><WellbeingPackPage /></RequireModule>} />
        <Route path="/dfr" element={<RequireModule module="daily_field_report"><ModulePage key="daily_field_report" module="daily_field_report" /></RequireModule>} />
        <Route path="/timesheets" element={<RequireModule module="timesheet"><ModulePage key="timesheet" module="timesheet" /></RequireModule>} />
        <Route path="/prestart" element={<RequireModule module="plant_prestart"><ModulePage key="plant_prestart" module="plant_prestart" /></RequireModule>} />
        <Route path="/risk" element={<RequireModule module="risk_assessment"><ModulePage key="risk_assessment" module="risk_assessment" /></RequireModule>} />
        <Route path="/leadership" element={<RequireModule module="field_leadership"><ModulePage key="field_leadership" module="field_leadership" /></RequireModule>} />
        <Route path="/plant" element={<RequireModule module="vehicle"><PlantPage /></RequireModule>} />
        <Route path="/plant/:id" element={<RequireModule module="vehicle"><AssetDetailPage /></RequireModule>} />
        <Route path="/vehicles" element={<Navigate to="/plant?cat=vehicle" replace />} />
        <Route path="/actions" element={<ActionsPage />} />
        <Route path="/actions/:id" element={<ActionDetailPage />} />
        <Route path="/scaffolds" element={<RequireModule module="scaffold"><ScaffoldsPage /></RequireModule>} />
        <Route path="/scaffolds/inspections/:id" element={<ScaffoldInspectionPage />} />
        <Route path="/scaffolds/:id" element={<ScaffoldDetailPage />} />
        <Route path="/scaffolds/:id/inspect" element={<ScaffoldInspectPage />} />
        <Route path="/admin/scaffolds" element={<RequireRole roles={['admin']}><ScaffoldSettingsPage /></RequireRole>} />
        <Route path="/investigations" element={<RequireModule module="investigation"><InvestigationsPage /></RequireModule>} />
        <Route path="/investigations/:id" element={<InvestigationDetailPage />} />
        <Route path="/audits" element={<RequireModule module="audit"><ModulePage key="audit" module="audit" /></RequireModule>} />
        <Route path="/records/new" element={<RecordFormPage />} />
        <Route path="/records/:id" element={<RecordDetailPage />} />
        <Route path="/records/:id/edit" element={<RecordFormPage />} />
        <Route path="/approvals" element={<RequireModule module="approvals"><ApprovalsPage /></RequireModule>} />
        <Route path="/admin/customise" element={<RequireRole roles={['admin']}><CustomisePage /></RequireRole>} />
        <Route path="/admin/branding" element={<RequireRole roles={['admin']}><BrandingPage /></RequireRole>} />
        <Route path="/admin/users" element={<Navigate to="/people" replace />} />
        <Route path="/admin/templates" element={<RequireLeader><TemplatesPage /></RequireLeader>} />
        <Route path="/admin/templates/:id" element={<RequireLeader><TemplateBuilderPage /></RequireLeader>} />
        <Route path="/admin/workflow" element={<RequireLeader><WorkflowPage /></RequireLeader>} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppShell>
  );
}
